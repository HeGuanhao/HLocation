"""USB-only iPhone location sessions. JSON lines on the parent's private pipes."""
import asyncio
from contextlib import AsyncExitStack, suppress
from dataclasses import dataclass
from hashlib import sha256
import json
import math
import os
from pathlib import Path
import sys
from threading import Thread


@dataclass(frozen=True)
class Phone:
    serial: str
    name: str
    version: str
    state: str


class DeviceError(Exception):
    """A message that can be shown without exposing device identifiers."""


def device_tag(serial):
    normalized = serial.replace('-', '').lower()
    return sha256(('HLocation recovery v1/' + normalized).encode()).hexdigest()


class Recovery:
    """Write before set(). Only clear a matching marker after the stop request."""
    def __init__(self, directory=None):
        self.directory = directory
        self.tags = set()
        if directory is not None:
            self.tags = {f.stem for f in directory.glob('*.pending')
                         if len(f.stem) == 64 and all(c in '0123456789abcdef' for c in f.stem)}

    def __contains__(self, serial):
        return device_tag(serial) in self.tags

    def __bool__(self):
        return bool(self.tags)

    def add(self, serial):
        if serial in self:
            return
        tag = device_tag(serial)
        if self.directory is not None:
            try:
                self.directory.mkdir(parents=True, exist_ok=True)
                with (self.directory / (tag + '.pending')).open('xb') as f:
                    f.write(b'1')
                    f.flush()
                    os.fsync(f.fileno())
            except OSError as error:
                raise DeviceError('无法保存断线恢复标记，已暂停发送。请检查磁盘空间及账户写入权限。') from error
        self.tags.add(tag)

    def discard(self, serial):
        tag = device_tag(serial)
        if self.directory is not None and tag in self.tags:
            (self.directory / (tag + '.pending')).unlink(missing_ok=True)
        self.tags.discard(tag)


def point(command):
    lat, lon = command.get('lat'), command.get('lon')
    for value, limit in ((lat, 90), (lon, 180)):
        if type(value) not in (float, int) or not -limit <= value <= limit or not math.isfinite(value):
            raise DeviceError('坐标无效，请重新选点。')
    return float(lat), float(lon)


class AppleUSB:
    def __init__(self):
        from pymobiledevice3.usbmux import list_devices
        from pymobiledevice3.lockdown import create_using_usbmux
        from pymobiledevice3.remote.userspace_tunnel import UserspaceRsdTunnel
        from pymobiledevice3.remote.userspace_tunnel import TunnelProvider
        from pymobiledevice3.remote.tunnel_service import CoreDeviceTunnelProxy
        from pymobiledevice3.services.dvt.instruments.dvt_provider import DvtProvider
        from pymobiledevice3.services.dvt.instruments.location_simulation import LocationSimulation
        from pymobiledevice3.services.amfi import AmfiService
        self.list_devices, self.connect = list_devices, create_using_usbmux
        self.tunnel, self.dvt = UserspaceRsdTunnel, DvtProvider
        self.location, self.amfi = LocationSimulation, AmfiService
        self.provider, self.proxy = TunnelProvider, CoreDeviceTunnelProxy

    async def devices(self):
        return [d.serial for d in await self.list_devices() if d.is_usb]

    async def info(self, serial, action):
        async with await self.connect(serial=serial, connection_type='USB',
                                      autopair=action == 'pair', pair_timeout=55) as phone:
            name = str(phone.all_values.get('DeviceName') or 'iPhone')[:64]
            if not phone.paired:
                state = 'trust'
            elif phone.all_values.get('DeviceClass') != 'iPhone':
                state = 'unsupported'
            elif tuple(int(x) for x in phone.product_version.split('.')[:2]) < (17, 4):
                state = 'unsupported'
            elif not await phone.get_developer_mode_status():
                if action == 'reveal':
                    await self.amfi(phone).reveal_developer_mode_option_in_ui()
                state = 'developer'
            else:
                state = 'ready'
            return Phone(serial, name, phone.product_version, state)

    async def open(self, serial, stack):
        async def usb_provider():
            phone = await self.connect(serial=serial, connection_type='USB', autopair=False)
            try:
                return self.provider(await self.proxy.create(phone), phone)
            except BaseException:
                await phone.close()
                raise

        rsd = await stack.enter_async_context(self.tunnel(provider_factory=usb_provider))
        if rsd.udid.replace('-', '').lower() != serial.replace('-', '').lower():
            raise DeviceError('设备已变更，请重新检测。')
        dvt = await stack.enter_async_context(self.dvt(rsd))
        location = await stack.enter_async_context(self.location(dvt))
        return location, dvt.dtx


class Controller:
    def __init__(self, usb, emit, recovery_dir=None):
        self.usb, self.emit = usb, emit
        self.phone = self.session = self.location = self.watcher = None
        self.position = None
        self.unconfirmed = Recovery(recovery_dir)
        self.retried = False
        self.review = False
        self.generation = 0
        self.state = 'checking'
        self.last = None

    def report(self, state=None, busy='', note=''):
        if state:
            self.state = state
        data = dict(state=self.state, busy=busy, note=note, generation=self.generation,
                    name=self.phone.name if self.phone else '',
                    version=self.phone.version if self.phone else '',
                    active=self.position, pending=bool(self.unconfirmed), review=self.review,
                    other=bool(self.phone and self.unconfirmed and self.phone.serial not in self.unconfirmed))
        if data != self.last:
            self.emit(data)
            self.last = data

    async def release(self):
        stack, self.session = self.session, None
        self.location = self.position = None
        if self.watcher:
            self.watcher.cancel()
            with suppress(asyncio.CancelledError, Exception):
                await self.watcher
            self.watcher = None
        if stack:
            with suppress(Exception):
                async with asyncio.timeout(5):
                    await stack.aclose()

    async def open_location(self):
        if self.session:
            return
        self.session = AsyncExitStack()
        self.location, transport = await self.usb.open(self.phone.serial, self.session)
        self.watcher = asyncio.create_task(transport.wait_disconnected())

    async def restore(self):
        await self.location.clear()
        # DVT stop is one-way. Keep the connection open briefly to catch a loss
        # during the write. Only a person checking Maps can verify the GPS fix.
        await asyncio.sleep(0.25)
        if self.watcher.done():
            raise ConnectionError('disconnected during clear')
        self.unconfirmed.discard(self.phone.serial)
        self.position = None
        self.retried = False

    async def recover(self):
        self.retried = True
        self.generation += 1
        self.report(busy='recover')
        try:
            async with asyncio.timeout(20):
                await self.open_location()
                await self.restore()
        except Exception as error:
            note = '自动恢复失败，请保持解锁并点“恢复真实定位”。' + ' (' + type(error).__name__ + ')'
        else:
            self.review = True
            note = '已自动发送恢复指令。请打开 iPhone 地图核对蓝点。'
        finally:
            await self.release()
        self.report('ready', note=note)

    async def lost(self, state, message):
        if self.phone:
            self.generation += 1
        self.phone = None
        self.retried = self.review = False
        await self.release()
        self.report(state, note=message)

    async def scan(self, action='poll'):
        try:
            async with asyncio.timeout(5):
                devices = await self.usb.devices()
        except Exception as error:
            await self.lost('driver', 'Apple 设备服务未响应，请安装或打开“Apple 设备”。' +
                            ' (' + type(error).__name__ + ')')
            return False
        if len(devices) != 1:
            if self.session and self.phone.serial in devices:
                with suppress(Exception):
                    async with asyncio.timeout(4):
                        await self.restore()
            await self.lost('multiple' if devices else 'usb',
                            '请只连接一台 iPhone。' if devices else '')
            return False
        serial = devices[0]
        if self.phone and self.phone.serial != serial:
            await self.lost('checking', '检测到手机已更换。')
        if self.watcher and self.watcher.done():
            await self.release()
            self.generation += 1
            self.report('interrupted', note='定位连接已断开。请保持原手机连接并解锁。')
            return False
        if action == 'poll' and self.phone and self.state in ('ready', 'unsupported'):
            return self.state == 'ready'
        if action in ('pair', 'reveal') and not self.phone:
            raise DeviceError('手机已经更换，请重新检测。')
        if self.session:
            if action != 'poll':
                self.report('ready')
            return True
        async with asyncio.timeout(65 if action == 'pair' else 10):
            phone = await self.usb.info(serial, action)
        if not self.phone or phone.serial != self.phone.serial:
            self.generation += 1
        self.phone = phone
        note = '已请求显示开关，请重新打开手机“设置 → 隐私与安全”。' if action == 'reveal' else ''
        self.report(phone.state, note=note)
        return phone.state == 'ready'

    async def command(self, data):
        action = data.get('action')
        if action not in ('pair', 'reveal', 'set', 'clear', 'check', 'poll', 'verified'):
            return
        try:
            if action in ('pair', 'reveal', 'set', 'clear', 'verified') and (
                    not self.phone or data.get('generation') != self.generation):
                raise DeviceError('连接已变化，请确认手机后重试。')
            if action == 'verified':
                if self.review:
                    self.review = False
                    self.generation += 1
                self.report()
                return
            if action in ('check', 'pair', 'reveal'):
                self.report(busy=action)
            if action not in ('set', 'clear'):
                ready = await self.scan(action)
                if (ready and not self.session and self.phone.serial in self.unconfirmed
                        and not self.retried):
                    await self.recover()
                return
            coords = point(data) if action == 'set' else None
            if not await self.scan() or data['generation'] != self.generation:
                return
            if self.unconfirmed and self.phone.serial not in self.unconfirmed:
                raise DeviceError('请先接回之前的手机，恢复真实定位。')
            if action == 'set' and self.review:
                raise DeviceError('请先在 iPhone 地图核实真实位置，再继续选点。')
            if action == 'set' and self.unconfirmed and not self.position:
                raise DeviceError('上次定位状态未知，请先恢复真实定位。')
            self.report(busy=action)
            async with asyncio.timeout(30):
                await self.open_location()
                if coords is not None:
                    self.unconfirmed.add(self.phone.serial)
                    await self.location.set(*coords)
                    self.position = coords
                else:
                    was_interrupted = bool(self.unconfirmed) and not self.position
                    await self.restore()
                    self.review = self.review or was_interrupted
            if action == 'clear':
                await self.release()
            self.report('ready', note='已发送恢复指令，请在 iPhone 地图核实。' if not coords else '')
        except DeviceError as error:
            if self.session and not self.position:
                await self.release()
            self.report(note=str(error))
        except Exception as error:
            await self.release()
            kind = type(error).__name__
            hint = {
                'PasswordRequiredError': '请先解锁手机，再点重新检测。',
                'UserDeniedPairingError': '手机未同意信任。请重新连接并在手机上点“信任”。',
                'PairingDialogResponsePendingError': '信任请求超时。请解锁手机并重新请求。',
                'DeveloperModeIsNotEnabledError': '请打开开发者模式，并在重启后确认。',
                'TimeoutError': '操作超时，请解锁手机、检查数据线后重试。',
                'InvalidServiceError': '开发服务不可用，请确认已在重启后开启开发者模式。',
            }.get(kind, '操作未完成，请解锁手机并重新检测。')
            self.report('interrupted' if action in ('set', 'clear') else
                        ('trust' if action == 'pair' else 'developer' if action == 'reveal' else 'locked'),
                        note=f'{hint} ({kind})')

    async def close(self):
        if self.location and self.phone.serial in self.unconfirmed:
            with suppress(Exception):
                async with asyncio.timeout(5):
                    await self.restore()
        await self.release()
        return not self.unconfirmed


def output(data):
    print(json.dumps(data, ensure_ascii=True, allow_nan=False), flush=True)


async def run():
    local = Path(os.environ.get('LOCALAPPDATA') or Path.home() / 'AppData' / 'Local')
    controller = Controller(AppleUSB(), output, local / 'HLocation' / 'Recovery')
    loop, queue = asyncio.get_running_loop(), asyncio.Queue()

    def read():
        try:
            for line in sys.stdin:
                data = json.loads(line)
                if not isinstance(data, dict):
                    continue
                if data.get('action') == 'exit':
                    return
                loop.call_soon_threadsafe(queue.put_nowait, data)
        finally:
            with suppress(RuntimeError):
                loop.call_soon_threadsafe(queue.put_nowait, {'action': 'exit'})

    Thread(target=read, daemon=True).start()
    try:
        await controller.command({'action': 'check'})
        while True:
            try:
                data = await asyncio.wait_for(queue.get(), 3)
            except TimeoutError:
                data = {'action': 'poll'}
            if data.get('action') == 'exit':
                break
            await controller.command(data)
    finally:
        ok = await controller.close()
        output({'state': 'closed', 'pending': not ok})


if __name__ == '__main__':
    # Match the Windows transport used by pymobiledevice3 for DTX and the userspace tunnel.
    if sys.platform == 'win32':
        asyncio.set_event_loop_policy(asyncio.WindowsSelectorEventLoopPolicy())
    if '--verify' in sys.argv:
        AppleUSB()
        print('Apple USB, DVT and location modules loaded.')
    else:
        asyncio.run(run())
