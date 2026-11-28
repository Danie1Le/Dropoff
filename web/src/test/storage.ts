/**
 * Puts customers in local storage as if they had been created in this browser earlier, `currentId` being the one
 * the app acts as. Uses the stored format directly, because that format outlives any one version of the app.
 */
export function rememberCustomers(customers: { id: number; name: string }[], currentId: number) {
  localStorage.setItem('dropoff.customers', JSON.stringify({ customers, currentId }));
}
