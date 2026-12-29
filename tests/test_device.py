import asyncio
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import AsyncMock

from device import Controller, DeviceError, Phone, Recovery, point


class Coordinates(TestCase):
    def test_valid(self):
        self.assertEqual(point(dict(lat=-90,lon=180)),(-90,180))

    def test_invalid(self):
        for lat,lon in [(0,181),(-91,0),(0,float('nan')),(True,1),('0',0),(None,0)]:
            with self.subTest(lat=lat,lon=lon), self.assertRaises(DeviceError):
                point(dict(lat=lat,lon=lon))


class USB:
    def __init__(self):
        self.ids = ['a']
        self.dev = True
        self.trust = True
        self.closed = []
        self.locations = []

    async def devices(self):
        return self.ids

    async def info(self, serial, action):
        if action == 'pair':
            self.trust = True
        return Phone(serial, 'Test', '27.2.1',
                     'trust' if not self.trust else 'ready' if self.dev else 'developer')

    async def open(self, serial, stack):
        loc = AsyncMock()
        self.locations.append(loc)
        stack.callback(self.closed.append, serial)
        self.disconnect = asyncio.Event()
        return loc, self

    async def wait_disconnected(self):
        await self.disconnect.wait()


class TestSession(IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.usb = USB()
        self.events = []
        self.ctrl = Controller(self.usb, self.events.append)
        self.addAsyncCleanup(self.ctrl.close)
        await self.do('check')

    async def do(self, action, lat=31, lon=121, generation=None):
        await self.ctrl.command(dict(action=action, lat=lat, lon=lon,
                                     generation=self.ctrl.generation if generation is None else generation))

    async def test_same_session_for_repeated_points(self):
        await self.do('set')
        await self.do('check')
        self.assertFalse(self.events[-1]['busy'])
        await self.do('set', 25, -120)
        self.assertEqual(len(self.usb.locations),1)
        loc = self.usb.locations[0]
        loc.set.assert_awaited_with(25,-120)
        self.assertEqual(self.events[-1]['active'], (25,-120))
        await self.do('clear')
        loc.clear.assert_awaited_once()
        self.assertFalse(self.events[-1]['pending'])
        self.assertEqual(self.usb.closed,['a'])

    async def test_multiple_devices(self):
        await self.do('set')
        self.usb.ids.append('b')
        await self.do('poll')
        self.assertEqual(self.ctrl.state,'multiple')
        self.usb.locations[0].clear.assert_awaited_once()
        self.assertFalse(self.events[-1]['pending'])

    async def test_wrong_device(self):
        self.usb.ids = ['b']
        await self.do('set')
        await self.do('set',generation=1)
        self.assertFalse(self.usb.locations)

    async def test_disconnect_and_return(self):
        await self.do('set')
        self.usb.ids = []
        await self.do('poll')
        self.assertEqual(self.ctrl.state,'usb')
        self.assertTrue(self.events[-1]['pending'])
        self.assertIsNone(self.events[-1]['active'])
        self.usb.ids = ['b']
        await self.do('check')
        await self.do('clear')
        self.assertEqual(len(self.usb.locations),1)
        self.usb.ids = ['a']
        await self.do('check')
        self.assertEqual(len(self.usb.locations),2)
        self.usb.locations[-1].clear.assert_awaited_once()
        self.assertTrue(self.events[-1]['review'])
        await self.do('set')
        self.assertEqual(len(self.usb.locations),2)
        self.assertFalse(self.events[-1]['pending'])
        await self.do('verified')
        await self.do('set')
        self.assertEqual(len(self.usb.locations),3)

    async def test_relaunch_after_process_loss(self):
        with TemporaryDirectory() as tmp:
            directory = Path(tmp) / 'Recovery'
            self.usb.ids = ['TEST-PHONE-123']
            first = Controller(self.usb,self.events.append,directory)
            await first.command(dict(action='check'))
            await first.command(dict(action='set',lat=35.11111,lon=119.11111,generation=first.generation))
            await first.release()  # discard transport without close() or a clear command
            marker, = directory.iterdir()
            self.assertEqual(marker.read_bytes(), b'1')
            self.assertNotIn('TEST', marker.name)
            self.usb.ids = ['other']
            restarted = Controller(self.usb,self.events.append,directory)
            await restarted.command(dict(action='check'))
            self.assertTrue(self.events[-1]['other'])
            self.assertTrue(marker.exists())
            self.assertEqual(len(self.usb.locations),1)
            self.usb.ids = ['testphone123']
            await restarted.command(dict(action='poll'))
            self.usb.locations[-1].clear.assert_awaited_once()
            self.usb.locations[-1].set.assert_not_awaited()
            self.assertTrue(self.events[-1]['review'])
            self.assertFalse(marker.exists())
            await restarted.command(dict(action='poll'))
            self.assertEqual(len(self.usb.locations),2)
            self.assertTrue(await restarted.close())

    async def test_abrupt_process_exit_and_reopen(self):
        script = """
import asyncio, os, sys
from pathlib import Path
sys.path.insert(0,'tests')
from test_device import USB
from device import Controller
async def interrupted():
    ctrl=Controller(USB(), lambda data: None, Path(sys.argv[1]))
    await ctrl.command({'action':'check'})
    await ctrl.command({'action':'set','lat':1.23456,'lon':2.34567,'generation':ctrl.generation})
    assert ctrl.position is not None
    os._exit(73)
asyncio.run(interrupted())
"""
        with TemporaryDirectory() as tmp:
            result = await asyncio.to_thread(subprocess.run, [sys.executable, '-B','-c',script,tmp],
                                             cwd=Path(__file__).resolve().parents[1],timeout=15)
            self.assertEqual(result.returncode,73)
            self.assertTrue(Recovery(Path(tmp)))
            reopened = Controller(self.usb,self.events.append,Path(tmp))
            await reopened.command(dict(action='check'))
            self.usb.locations[-1].clear.assert_awaited_once()
            self.assertTrue(self.events[-1]['review'])
            self.assertFalse(Recovery(Path(tmp)))
            await reopened.close()

    async def test_auto_clear_failure_preserves_marker_and_manual_retry(self):
        with TemporaryDirectory() as tmp:
            directory = Path(tmp)
            Recovery(directory).add('a')
            failed = Controller(self.usb,self.events.append,directory)
            original = self.usb.open
            self.usb.open = AsyncMock(side_effect=ConnectionError())
            await failed.command(dict(action='check'))
            self.assertIn('自动恢复失败', self.events[-1]['note'])
            self.assertTrue(self.events[-1]['pending'])
            await failed.command(dict(action='poll'))
            self.usb.open.assert_awaited_once()
            self.assertIn('a', Recovery(directory))
            self.usb.open = original
            await failed.command(dict(action='clear',generation=failed.generation))
            self.assertFalse(Recovery(directory))
            self.assertTrue(self.events[-1]['review'])
            self.assertTrue(await failed.close())

    async def test_storage_error_blocks_simulation(self):
        with TemporaryDirectory() as tmp:
            directory = Path(tmp) / 'Recovery'
            directory.write_text('not a directory')
            controller = Controller(self.usb,self.events.append,directory)
            await controller.command(dict(action='check'))
            await controller.command(dict(action='set',lat=0,lon=1,generation=controller.generation))
            self.assertIn('暂停发送',self.events[-1]['note'])
            self.usb.locations[-1].set.assert_not_awaited()
            await controller.close()

    async def test_disconnect_during_clear(self):
        await self.do('set')
        self.usb.locations[0].clear.side_effect = self.usb.disconnect.set
        await self.do('clear')
        self.assertTrue(self.events[-1]['pending'])
        self.assertIsNone(self.events[-1]['active'])
        await self.do('poll')
        self.assertTrue(self.events[-1]['review'])
        self.assertFalse(self.events[-1]['pending'])

    async def test_marker_before_initial_set_and_normal_cleanup(self):
        with TemporaryDirectory() as tmp:
            directory = Path(tmp)
            original = self.usb.open
            async def inspect(serial,stack):
                loc, transport = await original(serial,stack)
                loc.set.side_effect = lambda *args: self.assertIn('a', Recovery(directory))
                return loc,transport
            self.usb.open=inspect
            normal=Controller(self.usb,self.events.append,directory)
            await normal.command(dict(action='check'))
            await normal.command(dict(action='set',lat=2,lon=3,generation=normal.generation))
            self.assertEqual(normal.position,(2,3))
            self.assertTrue(await normal.close())
            self.assertFalse(Recovery(directory))

    async def test_interruption(self):
        await self.do('set')
        self.usb.disconnect.set()
        await asyncio.sleep(0)
        await self.do('poll')
        self.assertEqual(self.ctrl.state,'interrupted')
        self.assertTrue(self.events[-1]['pending'])
        self.assertIsNone(self.events[-1]['active'])

    async def test_pairing_and_reboot(self):
        self.usb.trust = self.usb.dev = False
        await self.do('check')
        self.assertEqual(self.ctrl.state,'trust')
        await self.do('set')
        self.assertFalse(self.usb.locations)
        await self.do('pair')
        self.assertEqual(self.ctrl.state,'developer')
        await self.do('reveal')
        self.assertIn('显示开关', self.events[-1]['note'])
        self.usb.dev=True
        await self.do('poll')
        self.assertEqual(self.ctrl.state,'ready')

    async def test_close_restores(self):
        await self.do('set')
        self.assertTrue(await self.ctrl.close())
        self.usb.locations[0].clear.assert_awaited_once()
        self.assertEqual(self.usb.closed,['a'])

    async def test_failed_clear(self):
        await self.do('set')
        self.usb.locations[0].clear.side_effect = ConnectionError()
        await self.do('clear')
        self.assertTrue(self.events[-1]['pending'])
        self.assertIsNone(self.events[-1]['active'])
        self.assertFalse(await self.ctrl.close())

    async def test_invalid_point_does_not_interrupt_session(self):
        await self.do('set')
        await self.do('set', 99, 1)
        self.assertEqual(self.events[-1]['active'],(31,121))
        self.assertIn('坐标无效', self.events[-1]['note'])

    async def test_driver_off(self):
        self.usb.devices=AsyncMock(side_effect=ConnectionRefusedError())
        await self.do('check')
        self.assertEqual(self.ctrl.state,'driver')
        self.assertIsNone(self.ctrl.phone)

    async def test_clear_without_session(self):
        await self.do('clear')
        self.usb.locations[0].clear.assert_awaited_once()
        self.usb.locations[0].set.assert_not_awaited()
        self.assertFalse(self.events[-1]['pending'])
