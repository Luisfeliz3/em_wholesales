import { useEffect, useRef, useState } from 'react';
import { Alert, Box, Divider } from '@mui/material';
import { useDispatch } from 'react-redux';
import { googleLogin } from '../../store/slices/authSlice';

const clientId = process.env.REACT_APP_GOOGLE_CLIENT_ID;
let scriptLoad;

function loadGoogleIdentity() {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!scriptLoad) {
    scriptLoad = new Promise((resolve, reject) => {
      const script = document.createElement('script');
      script.src = 'https://accounts.google.com/gsi/client';
      script.async = true;
      script.onload = () => {
        const identity = window.google?.accounts?.id;
        if (identity) resolve(identity);
        else reject(new Error('Google Identity did not initialize.'));
      };
      script.onerror = () => {
        script.remove();
        reject(new Error('Could not load Google Identity.'));
      };
      document.head.appendChild(script);
    }).catch(error => {
      scriptLoad = undefined;
      throw error;
    });
  }
  return scriptLoad;
}

export default function GoogleSignIn({ disabled }) {
  const button = useRef(null);
  const busy = useRef(false);
  const dispatch = useDispatch();
  const [unavailable, setUnavailable] = useState(false);

  useEffect(() => {
    if (!clientId) return;
    let active = true;
    loadGoogleIdentity().then(identity => {
      if (!active) return;
      identity.initialize({
        client_id: clientId,
        callback: async ({ credential }) => {
          if (!active || !credential || busy.current) return;
          busy.current = true;
          try {
            await dispatch(googleLogin(credential));
          } finally {
            busy.current = false;
          }
        },
      });
      identity.renderButton(button.current, { theme: 'outline', size: 'large', text: 'continue_with' });
    }).catch(() => {
      if (active) setUnavailable(true);
    });
    return () => { active = false; };
  }, [dispatch]);

  if (!clientId) return null;

  return (
    <>
      <Divider sx={{ my: 2 }}>OR</Divider>
      {unavailable ? (
        <Alert severity="warning" sx={{ mb: 2 }}>Google sign-in is temporarily unavailable.</Alert>
      ) : (
        <Box ref={button} inert={disabled ? '' : undefined}
          sx={{ display: 'flex', justifyContent: 'center', mb: 2 }} />
      )}
    </>
  );
}
