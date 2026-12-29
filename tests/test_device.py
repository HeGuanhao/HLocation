import asyncio
from unittest import IsolatedAsyncioTestCase, TestCase
from unittest.mock import AsyncMock

from device import Controller, DeviceError, Phone, point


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
        await self.do('set')
        self.assertEqual(len(self.usb.locations),1)
        await self.do('clear')
        self.assertFalse(self.events[-1]['pending'])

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
