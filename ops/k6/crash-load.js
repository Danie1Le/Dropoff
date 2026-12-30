// The load of the crash test (ops/perf/crash-test.sh, which starts this and kills services meanwhile): RATE orders a
// second for DURATION, placed like place-orders. Requests fail while order-service is down, so nothing here fails the
// run. Each 201 prints its order id, for the check that every order a customer was told about exists.
import placeOrder, { setup } from './place-orders.js';

export { setup };

export const options = {
  // A restarted container can come back on another address.
  dns: { ttl: '0' },
  scenarios: {
    crash_load: {
      executor: 'constant-arrival-rate',
      rate: Number(__ENV.RATE || 10),
      timeUnit: '1s',
      duration: __ENV.DURATION || '10m',
      preAllocatedVUs: 20,
      maxVUs: 200,
    },
  },
};

export default function (data) {
  const res = placeOrder(data);
  if (res.status === 201) {
    console.log(`order-created ${res.json().id}`);
  }
}
