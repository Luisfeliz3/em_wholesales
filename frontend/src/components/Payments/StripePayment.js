import React, { useEffect, useState } from 'react';
import {
  Alert, Box, Button, CircularProgress, Dialog, DialogActions, DialogContent,
  DialogTitle, MenuItem, TextField,
} from '@mui/material';
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js';
import { loadStripe } from '@stripe/stripe-js';
import API from '../../utils/api';

const publishableKey = process.env.REACT_APP_STRIPE_PUBLISHABLE_KEY;
const stripePromise = publishableKey ? loadStripe(publishableKey) : null;

function PaymentForm({ order, clientSecret, cards, onClose, onSuccess, onCanceled }) {
  const stripe = useStripe();
  const elements = useElements();
  const [card, setCard] = useState(cards[0]?.id || '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');

    try {
      const { paymentIntent: existing } = await stripe.retrievePaymentIntent(clientSecret);
      let intent = existing;
      if (!intent || ['requires_payment_method', 'requires_confirmation', 'requires_action'].includes(intent.status)) {
        const result = card
          ? await stripe.confirmCardPayment(clientSecret, { payment_method: card })
          : await stripe.confirmPayment({
              elements,
              redirect: 'if_required',
              confirmParams: { return_url: `${window.location.origin}/orderconfirmation/${order._id}` },
            });
        if (result.error) {
          setError(result.error.message);
          return;
        }
        intent = result.paymentIntent;
      }

      if (!intent) throw new Error('Stripe did not return a payment status. Please try again.');
      const { data } = await API.post('/stripe/confirm-payment', {
        orderId: order._id,
        paymentIntentId: intent.id,
      });
      if (data.data.isPaid) {
        onSuccess(data.data);
      } else if (data.data.inventoryStatus === 'released') {
        onCanceled('This payment was canceled. Review your cart before trying again.');
      } else {
        setError('Payment is still processing. Check again in a moment.');
      }
    } catch (err) {
      setError(err.response?.data?.message || err.message || 'Could not verify payment.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <Box component="form" onSubmit={submit}>
      {cards.length > 0 && (
        <TextField select fullWidth label="Payment method" value={card} sx={{ mb: 2 }}
          disabled={busy} onChange={event => setCard(event.target.value)}>
          {cards.map(method => (
            <MenuItem key={method.id} value={method.id}>
              {method.card.brand} ending in {method.card.last4}
            </MenuItem>
          ))}
          <MenuItem value="">Use a new card</MenuItem>
        </TextField>
      )}
      {!card && <PaymentElement />}
      {error && <Alert severity="error" sx={{ mt: 2 }}>{error}</Alert>}
      <DialogActions sx={{ px: 0 }}>
        <Button disabled={busy} onClick={onClose}>Back</Button>
        <Button type="submit" variant="contained" disabled={!stripe || !elements || busy}>
          {busy ? <CircularProgress size={24} /> : `Pay $${order.totalPrice.toFixed(2)}`}
        </Button>
      </DialogActions>
    </Box>
  );
}

export default function StripePayment({ order, onClose, onSuccess, onCanceled }) {
  const [payment, setPayment] = useState(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!stripePromise) return;
    let active = true;
    setError('');
    async function prepare() {
      try {
        const { data } = await API.post('/stripe/create-payment-intent', { orderId: order._id });
        const cards = await API.get('/stripe/payment-methods').catch(() => null);
        if (active) setPayment({ clientSecret: data.clientSecret, cards: (cards?.data?.data || []).filter(method => method.type === 'card') });
      } catch (err) {
        if (active) setError(err.response?.data?.message || 'Could not prepare payment.');
      }
    }
    prepare();
    return () => { active = false; };
  }, [order._id, attempt]);

  return (
    <Dialog open fullWidth maxWidth="sm">
      <DialogTitle>Secure payment</DialogTitle>
      <DialogContent>
        {!stripePromise && <Alert severity="error">Stripe is unavailable.</Alert>}
        {error && <Alert severity="error">{error}</Alert>}
        {stripePromise && !payment && !error && <CircularProgress aria-label="Preparing payment" />}
        {payment && (
          <Elements stripe={stripePromise} options={{ clientSecret: payment.clientSecret }}>
            <PaymentForm order={order} {...payment} onClose={onClose}
              onSuccess={onSuccess} onCanceled={onCanceled} />
          </Elements>
        )}
        {!payment && (
          <DialogActions>
            <Button onClick={onClose}>Back</Button>
            {error && <Button onClick={() => setAttempt(value => value + 1)}>Retry</Button>}
          </DialogActions>
        )}
      </DialogContent>
    </Dialog>
  );
}
