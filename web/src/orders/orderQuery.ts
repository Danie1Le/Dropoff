import { queryOptions } from '@tanstack/react-query';
import { orderApi } from '../api/clients';
import { dataOf } from '../api/request';

/** One order loaded over REST, under one query key, so whatever changes the order can have it loaded again. */
export function orderQuery(orderId: number) {
  return queryOptions({
    queryKey: ['order', orderId],
    queryFn: () => dataOf(orderApi.GET('/orders/{id}', { params: { path: { id: orderId } } })),
  });
}
