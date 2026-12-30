// Measures the time from a status change to the screen: opens the tracking page of each of 50 orders in a real browser,
// then sends Accept, Start preparing and Ready from inside the page. A sample runs from sending the request to the
// timeline marking the new step as current, both read with the page's performance.now(). Prints the median, p95 and
// maximum. ops/perf/status-latency.sh starts a stack and runs this against it; it is never part of CI.
//
// Environment: BASE_URL, the web app in front of the three services; MEASURE_SECONDS, open no new order after this
// long (none: measure all 50); BROWSER_CHANNEL, an installed browser such as msedge instead of Playwright's Chromium.
import { randomUUID } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';

const ORDERS = 50;
const STEPS = [
  { command: 'accept', status: 'ACCEPTED' },
  { command: 'start-preparing', status: 'PREPARING' },
  { command: 'ready', status: 'READY' },
];
const PLACE = { address: '600 Congress Ave, Austin', lat: 30.2611, lng: -97.7522 };

/** Median (the middle, or the mean of the two middle values), p95 (nearest rank) and maximum. */
export function summarize(samples) {
  const sorted = [...samples].sort((a, b) => a - b);
  const middle = sorted.length / 2;
  return {
    median: (sorted[Math.ceil(middle) - 1] + sorted[Math.floor(middle)]) / 2,
    p95: sorted[Math.ceil(sorted.length * 0.95) - 1],
    max: sorted[sorted.length - 1],
  };
}

/** The timeline's current step, as a selector: the one the page marks for assistive technology too. */
export const currentStep = (status) =>
  `ol[aria-labelledby="order-status"] > [aria-current="step"][aria-labelledby="step-${status}"]`;

/* global document, MutationObserver -- in the page */
/** Runs in the page: sends the command, and resolves once its answer is in and the timeline shows the new step. */
export function timeChange({ path, selector }) {
  return new Promise((resolve, reject) => {
    let shown;
    let answered;
    const settle = () => {
      if (shown === undefined || answered === undefined) return;
      observer.disconnect();
      resolve({ ms: shown - sent, beforeAnswer: shown < answered });
    };
    const observer = new MutationObserver(() => {
      if (shown !== undefined || !document.querySelector(selector)) return;
      shown = performance.now();
      settle();
    });
    observer.observe(document.body, { subtree: true, childList: true, attributes: true });
    setTimeout(() => reject(new Error(`${path}: not answered and on screen within 10 s`)), 10_000);
    const sent = performance.now();
    fetch(path, { method: 'POST' }).then((response) => {
      if (!response.ok) reject(new Error(`${path} answered ${response.status}`));
      answered = performance.now();
      settle();
    }, reject);
  });
}

async function measure(baseUrl, seconds) {
  const post = (path, body, headers = {}) =>
    fetch(new URL(path, baseUrl), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...headers },
      body: JSON.stringify(body),
    });
  const created = async (path, body) => {
    const response = await post(path, body);
    if (!response.ok) throw new Error(`${path} answered ${response.status}: ${await response.text()}`);
    return (await response.json()).id;
  };
  const merchantId = await created('/api/merchant/v1/merchants', { name: 'Latency Kitchen', ...PLACE });
  const menuItemId = await created(`/api/merchant/v1/merchants/${merchantId}/menu-items`, { name: 'Taco', priceCents: 499 });
  const customerId = await created('/api/order/v1/customers', { name: 'Latency Customer', ...PLACE });

  /** Places an order. Order-service learns of the merchant and its menu over Kafka, so the first one may have to wait. */
  const placeOrder = async () => {
    const body = { customerId, merchantId, lines: [{ menuItemId, quantity: 1 }] };
    for (const giveUp = Date.now() + 60_000; ; await new Promise((resolve) => setTimeout(resolve, 500))) {
      const response = await post('/api/order/v1/orders', body, { 'Idempotency-Key': randomUUID() });
      const answer = await response.json();
      if (response.status === 201) return answer.id;
      if (!['MERCHANT_UNKNOWN', 'MENU_ITEM_UNKNOWN'].includes(answer.code) || Date.now() > giveUp) {
        throw new Error(`Placing an order answered ${response.status} ${answer.code}`);
      }
    }
  };

  const samples = [];
  const browser = await chromium.launch({ channel: process.env.BROWSER_CHANNEL });
  try {
    const context = await browser.newContext();
    // No map tiles: nothing is fetched from outside the stack.
    await context.route(
      (url) => url.origin !== new URL(baseUrl).origin,
      (route) => route.abort(),
    );
    const page = await context.newPage();
    const end = Date.now() + seconds * 1000;
    for (let i = 0; i < ORDERS && Date.now() < end; i += 1) {
      const orderId = await placeOrder();
      await page.goto(new URL(`/orders/${orderId}`, baseUrl).href);
      await page.locator(currentStep('PLACED')).waitFor();
      await page.getByRole('status').filter({ hasText: 'Live' }).waitFor();
      for (const { command, status } of STEPS) {
        const path = `/api/order/v1/merchants/${merchantId}/orders/${orderId}/${command}`;
        samples.push(await page.evaluate(timeChange, { path, selector: currentStep(status) }));
      }
    }
  } finally {
    await browser.close();
  }
  return samples;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const samples = await measure(process.env.BASE_URL ?? 'http://localhost:8080', Number(process.env.MEASURE_SECONDS || Infinity));
  const { median, p95, max } = summarize(samples.map(({ ms }) => ms));
  const early = samples.filter(({ beforeAnswer }) => beforeAnswer).length;
  console.log(`Status change to screen, ${samples.length} changes on ${samples.length / STEPS.length} orders`);
  for (const [name, ms] of Object.entries({ median, p95, max })) console.log(`  ${name.padEnd(6)} ${ms.toFixed(0)} ms`);
  console.log(`  on screen before the HTTP answer: ${early} of ${samples.length}`);
}
