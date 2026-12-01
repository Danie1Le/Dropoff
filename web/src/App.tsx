import { QueryClientProvider, type QueryClient } from '@tanstack/react-query';
import { BrowserRouter, Route, Routes } from 'react-router';
import { CreateCustomerPage } from './customers/CreateCustomerPage';
import { Layout } from './Layout';
import { MerchantListPage } from './merchants/MerchantListPage';
import { MerchantPage } from './merchants/MerchantPage';
import { NotFoundPage } from './NotFoundPage';
import { OrderPage } from './orders/OrderPage';
import { YourOrdersPage } from './orders/YourOrdersPage';

/** Where the app is served from: `/` normally, the repository's path on GitHub Pages for the demo build. */
const BASENAME = import.meta.env.BASE_URL.replace(/\/$/, '') || '/';

/** The whole web app: its routes inside the shared layout. The query cache is passed in so tests get a fresh one. */
export function App({ queryClient }: { queryClient: QueryClient }) {
  return (
    <QueryClientProvider client={queryClient}>
      <BrowserRouter basename={BASENAME}>
        <Routes>
          <Route element={<Layout />}>
            <Route index element={<MerchantListPage />} />
            <Route path="customers/new" element={<CreateCustomerPage />} />
            <Route path="merchants/:id" element={<MerchantPage />} />
            <Route path="orders" element={<YourOrdersPage />} />
            <Route path="orders/:id" element={<OrderPage />} />
            <Route path="*" element={<NotFoundPage />} />
          </Route>
        </Routes>
      </BrowserRouter>
    </QueryClientProvider>
  );
}
