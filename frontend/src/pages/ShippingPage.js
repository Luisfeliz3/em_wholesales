import React, { useEffect, useRef, useState } from 'react';
import {
  Alert,
  Checkbox,
  FormControlLabel,
  Container,
  Paper,
  TextField,
  MenuItem,
  Button,
  Typography,
  Box,
  Stepper,
  Step,
  StepLabel,
} from '@mui/material';
import { useNavigate } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { saveShippingAddress } from '../store/slices/cartSlice';
import API from '../utils/api';

const steps = ['Shipping', 'Review & Pay'];

function addressFields(address = {}) {
  return {
    street: address.street || '',
    city: address.city || '',
    state: address.state || '',
    zipCode: address.zipCode || '',
    country: address.country || 'United States',
  };
}

const ShippingPage = () => {
  const { shippingAddress } = useSelector((state) => state.cart);
  const [addresses, setAddresses] = useState([]);
  const { userInfo } = useSelector((state) => state.auth);
  
  const [formData, setFormData] = useState(() => addressFields(shippingAddress));
  const [selectedAddress, setSelectedAddress] = useState('');
  const [saveAddress, setSaveAddress] = useState(false);
  const [savingAddress, setSavingAddress] = useState(false);
  const [addressError, setAddressError] = useState('');
  const editedAddress = useRef(Boolean(shippingAddress.street));

  const dispatch = useDispatch();
  const navigate = useNavigate();

  useEffect(() => {
    if (!userInfo) return;
    let active = true;
    API.get('/profile').then(({ data }) => {
      if (!active) return;
      const saved = (data.data.addresses || []).filter(address => address.type === 'shipping');
      setAddresses(saved);
      const preferred = saved.find(address => address.isDefault) || saved[0];
      if (preferred && !editedAddress.current) {
        setFormData(addressFields(preferred));
        setSelectedAddress(preferred._id);
      }
    }).catch(() => {
      if (active) setAddresses([]);
    });
    return () => { active = false; };
  }, [userInfo]);

  function selectAddress(event) {
    const address = addresses.find(item => item._id === event.target.value);
    if (!address) return;
    editedAddress.current = true;
    setSelectedAddress(address._id);
    setFormData(addressFields(address));
  }

  const handleChange = (e) => {
    editedAddress.current = true;
    setSelectedAddress('');
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (event) => {
    event.preventDefault();
    setAddressError('');
    const shipping = Object.fromEntries(Object.entries(formData).map(([key, value]) => [key, value.trim()]));
    if (Object.values(shipping).some(value => !value)) {
      setAddressError('Please fill in all shipping fields.');
      return;
    }

    const alreadySaved = addresses.some(address =>
      Object.entries(shipping).every(([key, value]) => address[key]?.trim().toLowerCase() === value.toLowerCase())
    );
    if (userInfo && saveAddress && !selectedAddress && !alreadySaved) {
      setSavingAddress(true);
      try {
        await API.post('/profile/address', {
          ...shipping,
          type: 'shipping',
          isDefault: addresses.length === 0,
        });
      } catch {
        setAddressError('Could not save this address. Try again or clear the checkbox to continue.');
        return;
      } finally {
        setSavingAddress(false);
      }
    }

    dispatch(saveShippingAddress(shipping));
    navigate('/placeorder');
  };

  return (
    <Container maxWidth="md" sx={{ py: 4 }}>
      <Stepper activeStep={0} sx={{ mb: 4 }}>
        {steps.map((label) => (
          <Step key={label}>
            <StepLabel>{label}</StepLabel>
          </Step>
        ))}
      </Stepper>

      <Paper elevation={3} sx={{ p: 4 }}>
        <Typography variant="h4" component="h1" gutterBottom>
          Shipping Address
        </Typography>

        <Typography variant="body1" color="text.secondary" sx={{ mb: 3 }}>
          Hello {userInfo?.name}, where should we deliver your order?
        </Typography>

        <Box component="form" onSubmit={handleSubmit}>
          {addresses.length > 0 && (
            <TextField select fullWidth label="Use a saved shipping address" value={selectedAddress}
              onChange={selectAddress} margin="normal">
              <MenuItem value="" disabled>Select an address</MenuItem>
              {addresses.map(address => (
                <MenuItem key={address._id} value={address._id}>
                  {address.street}, {address.city} {address.isDefault && '(Default)'}
                </MenuItem>
              ))}
            </TextField>
          )}
          <TextField
            required
            fullWidth
            label="Street Address"
            name="street"
              autoComplete="shipping street-address"
            value={formData.street}
            onChange={handleChange}
            margin="normal"
          />
          
          <Box sx={{ display: 'flex', gap: 2, mt: 2 }}>
            <TextField
              required
              fullWidth
              label="City"
              name="city"
              autoComplete="shipping address-level2"
              value={formData.city}
              onChange={handleChange}
            />
            <TextField
              required
              fullWidth
              label="State"
              name="state"
              autoComplete="shipping address-level1"
              value={formData.state}
              onChange={handleChange}
            />
          </Box>

          <Box sx={{ display: 'flex', gap: 2, mt: 2 }}>
            <TextField
              required
              fullWidth
              label="ZIP Code"
              name="zipCode"
              autoComplete="shipping postal-code"
              value={formData.zipCode}
              onChange={handleChange}
            />
            <TextField
              required
              fullWidth
              label="Country"
              name="country"
              autoComplete="shipping country-name"
              value={formData.country}
              onChange={handleChange}
            />
          </Box>

          {userInfo && !selectedAddress && (
            <FormControlLabel
              control={<Checkbox checked={saveAddress} onChange={event => setSaveAddress(event.target.checked)} />}
              label="Save this address for future orders"
            />
          )}
          {addressError && <Alert severity="error" sx={{ mt: 2 }}>{addressError}</Alert>}

          <Box sx={{ display: 'flex', justifyContent: 'space-between', mt: 4 }}>
            <Button
              variant="outlined"
              onClick={() => navigate('/cart')}
            >
              Back to Cart
            </Button>
            <Button
              type="submit"
              disabled={savingAddress}
              variant="contained"
              size="large"
            >
              {savingAddress ? 'Saving address…' : 'Review Order'}
            </Button>
          </Box>
        </Box>
      </Paper>
    </Container>
  );
};

export default ShippingPage;