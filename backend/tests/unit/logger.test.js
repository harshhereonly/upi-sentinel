const pino = require('pino');
const { options } = require('../../src/config/logger');

it('never writes bearer tokens or cookies to the logs', () => {
  let out = '';
  pino({ ...options, level: 'info' }, { write: (s) => { out += s; } })
    .info({ req: { headers: { authorization: 'Bearer abc.def.ghi', cookie: 'sid=1234', host: 'x' } } }, 'request');
  expect(out).toContain('"host":"x"');
  expect(out).not.toMatch(/abc\.def|sid=1234/);
});
