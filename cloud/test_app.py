import datetime as dt
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

import app
import ghim_flights_core as core


class CloudApiTests(unittest.TestCase):
    def setUp(self):
        self.client = TestClient(app.app)

    def test_search_validation(self):
        today = dt.date.today().isoformat()
        for legs in [f"HA1-TPE-{today}", f"HAN-HAN-{today}", "HAN-TPE-2027-02-30", f"HAN-TPE-{(dt.date.today() + dt.timedelta(days=331)).isoformat()}"]:
            res = self.client.get('/api/live/search', params={'trip': 'one-way', 'legs': legs})
            self.assertEqual(res.status_code, 400, legs)
        legs = ','.join(f'HAN-TPE-{today}' for _ in range(4))
        self.assertEqual(self.client.get('/api/live/search', params={'trip': 'multi-city', 'legs': legs}).status_code, 400)

    def test_dates_validation(self):
        today = dt.date.today()
        far = (today + dt.timedelta(days=331)).isoformat()
        self.assertEqual(self.client.get('/api/live/dates', params={'origin': 'HAN', 'destination': 'TPE', 'from': today.isoformat(), 'to': far}).status_code, 400)
        self.assertEqual(self.client.get('/api/live/dates', params={'origin': 'HAN', 'destination': 'TPE', 'from': today.isoformat(), 'to': '2027-02-30'}).status_code, 400)

    def test_serialized_search_and_cache_header(self):
        payload = {'source': 'google', 'engine': 'fli', 'cached': False, 'currency': 'VND', 'results': [{'price': 1230000, 'booking_url': 'https://www.google.com/travel/flights/booking?tfs=test'}]}
        with patch.object(core, '_fetch_google_flights', return_value=payload):
            day = (dt.date.today() + dt.timedelta(days=2)).isoformat()
            res = self.client.get('/api/live/search', params={'trip': 'one-way', 'legs': f'HAN-TPE-{day}'})
        self.assertEqual(res.status_code, 200)
        self.assertEqual(res.json()['results'][0]['price'], 1230000)
        self.assertIn('s-maxage=3600', res.headers['cache-control'])

    def test_cors_and_read_only(self):
        good = self.client.get('/api/flights/status', headers={'Origin': 'https://ghim-travel.web.app'})
        self.assertEqual(good.headers.get('access-control-allow-origin'), 'https://ghim-travel.web.app')
        bad = self.client.get('/api/flights/status', headers={'Origin': 'https://evil.example'})
        self.assertIsNone(bad.headers.get('access-control-allow-origin'))
        self.assertEqual(self.client.post('/api/prices/manual').status_code, 404)
        self.assertEqual(self.client.get('/api/traveloka/status').status_code, 404)

    def test_aviasales_without_token(self):
        with patch.dict('os.environ', {'TRAVELPAYOUTS_TOKEN': ''}):
            res = self.client.get('/api/flights/dates')
            self.assertEqual(res.status_code, 503)
            self.assertEqual(res.json()['error'], 'no_token')


if __name__ == '__main__':
    unittest.main()
