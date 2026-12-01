import { configureStore } from '@reduxjs/toolkit';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import OrderConfirmationPage from './OrderConfirmationPage';
import OrderDetailsPage from './OrderDetailsPage';
import orderReducer from '../store/slices/orderSlice';
import API from '../utils/api';

jest.mock('../utils/api', () => ({
  __esModule: true,
  default: { get: jest.fn(), post: jest.fn() },
}));

const orderId = '000000000000000000000001';
const shopper = { _id: 'shopper', name: 'Test Shopper' };
const createdAt = '2026-01-10T15:00:00.000Z';
const orderItem = { name: 'Detergent', product: { _id: 'product-1' }, price: 12, quantity: 2 };

function renderOrderPage(path, route, element) {
  const store = configureStore({
    reducer: {
      auth: (state = { userInfo: shopper }) => state,
      order: orderReducer,
    },
  });

  render(
    <Provider store={store}>
      <MemoryRouter
        initialEntries={[path]}
        future={{ v7_startTransition: true, v7_relativeSplatPath: true }}
      >
        <Routes><Route path={route} element={element} /></Routes>
      </MemoryRouter>
    </Provider>
  );
}

beforeEach(() => {
  jest.resetAllMocks();
});

test('View Details renders populated products, older product IDs, and deleted products', async () => {
  API.get.mockResolvedValue({
    data: { data: {
      _id: orderId,
      createdAt,
      isPaid: true,
      orderItems: [
        { ...orderItem, _id: 'item-1' },
        { ...orderItem, _id: 'item-2', name: 'Older item', product: 'legacy-product-id' },
        { ...orderItem, _id: 'item-3', name: 'Deleted item', product: null },
      ],
    } },
  });

  renderOrderPage(`/order/${orderId}`, '/order/:id', <OrderDetailsPage />);

  expect(await screen.findByRole('heading', { name: 'Order Details' })).toBeInTheDocument();
  expect(screen.getByText('Product ID: product-1')).toBeInTheDocument();
  expect(screen.getByText('Product ID: legacy-product-id')).toBeInTheDocument();
  expect(screen.getByRole('row', { name: /deleted item/i })).toBeInTheDocument();
  expect(screen.getByRole('link', { name: 'View Receipt' }))
    .toHaveAttribute('href', `/orderconfirmation/${orderId}`);
});

test('shows a printable receipt only after the backend confirms payment', async () => {
  const pending = { _id: orderId, createdAt, isPaid: false, orderItems: [orderItem], totalPrice: 24 };
  const paid = { ...pending, isPaid: true, paidAt: createdAt };
  API.get
    .mockResolvedValueOnce({ data: { data: pending } })
    .mockResolvedValueOnce({ data: { data: pending } })
    .mockResolvedValueOnce({ data: { data: paid } });
  API.post
    .mockResolvedValueOnce({ data: { data: pending } })
    .mockResolvedValueOnce({ data: { data: paid } });

  renderOrderPage(
    `/orderconfirmation/${orderId}?payment_intent=pi_test_receipt`,
    '/orderconfirmation/:id',
    <OrderConfirmationPage />
  );

  expect(await screen.findByText('Payment is awaiting confirmation.')).toBeInTheDocument();
  expect(screen.queryByRole('heading', { name: 'Receipt' })).not.toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Print Receipt' })).not.toBeInTheDocument();
  expect(API.post).toHaveBeenCalledWith(
    '/stripe/confirm-payment',
    { orderId, paymentIntentId: 'pi_test_receipt' },
    expect.anything()
  );

  fireEvent.click(screen.getByRole('button', { name: 'Check Payment Status' }));

  expect(await screen.findByText('Order complete')).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'Receipt' })).toBeInTheDocument();
  expect(screen.getByRole('row', { name: /detergent.*\$24\.00/i })).toBeInTheDocument();

  const print = jest.spyOn(window, 'print').mockImplementation(() => {});
  try {
    fireEvent.click(screen.getByRole('button', { name: 'Print Receipt' }));
    expect(print).toHaveBeenCalledTimes(1);
  } finally {
    print.mockRestore();
  }
});
