import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 2 },
    { duration: '60s', target: 6 },
    { duration: '60s', target: 10 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.05'],
    http_req_duration: ['p(95)<5000'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8000';
const USERNAME = __ENV.USERNAME || 'folklore';
const PASSWORD = __ENV.PASSWORD || 'folklore-dev';

function getToken() {
  const res = http.post(`${BASE_URL}/auth/token`, JSON.stringify({ username: USERNAME, password: PASSWORD }), {
    headers: { 'Content-Type': 'application/json' },
  });
  check(res, { 'token status 200': (r) => r.status === 200 });
  return res.json('access_token');
}

export default function () {
  const token = getToken();
  const headers = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${token}`,
  };

  const payload = {
    prompt: 'A mythic warrior discovers an ancient sentient blade in moonlight.',
    style_profile: 'mythic',
    consistency_profile: 'strict',
  };

  const res = http.post(`${BASE_URL}/storyboard`, JSON.stringify(payload), { headers });
  check(res, {
    'storyboard status 200': (r) => r.status === 200,
    'storyboard includes panels': (r) => {
      try {
        const body = r.json();
        return Array.isArray(body.panels) && body.panels.length > 0;
      } catch (e) {
        return false;
      }
    },
  });

  sleep(1);
}
