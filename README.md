# EM WholeSales

EM WholeSales is a full-stack e-commerce app for browsing wholesale products, placing orders, and managing a storefront. Shoppers can choose product options, sign in with email or Google, save a shipping address, pay with Stripe, and print receipts. Administrators can manage the catalog, prices, stock, product visibility, and images.

[Hosted storefront](https://em-wholesales-1.onrender.com) · [Hosted API health endpoint](https://em-wholesales-api.onrender.com/api/health)

## Quick start

Use Node.js 22 and npm. You’ll also need a MongoDB database and a Stripe test secret key. Google sign-in and image uploads have their own setup steps below.

### 1. Install dependencies

```bash
git clone https://github.com/Luisfeliz3/em_wholesales.git
cd em_wholesales
npm ci
npm ci --prefix backend --ignore-scripts
npm ci --prefix frontend
```

The root install supplies shared dependencies, including the Google Cloud Storage library. The backend install skips its package lifecycle scripts, which otherwise also run a frontend install.

### 2. Configure the backend and frontend

Create or update `backend/.env`:

```dotenv
PORT=4000
CORS_ORIGIN=http://localhost:3000
MONGO_URI=mongodb+srv://<database-user>:<password>@<cluster-host>/em_wholesales_dev?retryWrites=true&w=majority
JWT_SECRET=<long-random-signing-secret>
STRIPE_SECRET_KEY=<Stripe-test-secret-key>
```

Use a development Atlas database or a local MongoDB replica set. Checkout uses MongoDB transactions when reserving stock. For Atlas, use a database user with access to the development database and add your machine’s IP to the Atlas IP Access List. Start with a separate database if you plan to create test products or orders.

Create or update `frontend/.env`:

```dotenv
REACT_APP_API_URL=http://localhost:4000/api
REACT_APP_STRIPE_PUBLISHABLE_KEY=<Stripe-test-publishable-key>
PUBLIC_URL=/
```

`REACT_APP_API_URL` ends in `/api` because the frontend adds paths such as `/products`. `CORS_ORIGIN` is the storefront origin, with no path or trailing slash. Keep database credentials, the JWT signing secret, the Stripe secret key, and webhook signing secrets in backend settings. React embeds its environment configuration in the browser bundle.

### 3. Start the app

From the repo root, start Express in one terminal:

```bash
npm --prefix backend run server
```

In another terminal, start React:

```bash
PORT=3000 REACT_APP_API_URL=http://localhost:4000/api npm --prefix frontend start
```

Open the [local storefront](http://localhost:3000). The API listens on port `4000`. Use these checks to verify that MongoDB is connected and the API can return the catalog:

```bash
curl -fsS http://localhost:4000/api/health
curl -fsS 'http://localhost:4000/api/products?limit=1'
```

The health response should include `"database":"connected"`. The products response should include a `data` array. A new database starts with an empty catalog.

### 4. Add sample products if needed

An existing admin can add products from `/admin`. For a disposable development database, this command loads the repository’s sample catalog:

```bash
npm --prefix backend run seedProductDb
```

**This replaces the database’s existing products.** The separate `seedUserDb` command replaces all users. Use these seed commands only on a disposable database. For an existing database with exactly one admin, the [interactive admin password reset](backend/scripts/reset-admin-password.js) changes that account’s password without reseeding users.

## How the app connects

```mermaid
flowchart LR
    Browser["Shopper or admin browser"] --> React["React storefront<br/>React Router, Redux Toolkit, Material UI"]
    React -->|"HTTPS or local HTTP<br/>JSON requests under /api"| Express["Express API"]
    Express -->|"Mongoose queries and transactions"| Mongo[("MongoDB<br/>Users, products, carts, orders")]
    Express -->|"Verify Google ID token"| Google["Google Identity"]
    React -->|"Google sign-in and Stripe payment forms"| Providers["Google Identity and Stripe.js"]
    Express -->|"Create, verify, and capture payments"| Stripe["Stripe"]
    Stripe -->|"Signed webhook"| Express
    Express -->|"Store product images"| GCS["Google Cloud Storage"]
```

The [frontend API client](frontend/src/utils/api.js) adds the API base URL and attaches the signed-in user’s token as an `Authorization: Bearer` header. [Express](backend/server.js) mounts the route groups under `/api`. Mongoose reads and writes the database on the server. Payment and image-upload credentials stay there too.

| Path | Purpose | Access |
| --- | --- | --- |
| `GET /api/health` | Check API and database readiness | Public |
| `GET /api/products`, `GET /api/products/:id` | Browse or read a product | Public |
| `POST /api/auth/register`, `POST /api/auth/login`, `POST /api/auth/google` | Register or exchange sign-in credentials for an app token | Public |
| `GET /api/cart`, `POST /api/cart/sync` | Load and sync a shopper’s cart | Signed in |
| `GET /api/profile`, `POST /api/profile/address` | Read the profile or save an address | Signed in |
| `POST /api/orders`, `GET /api/orders/myorders`, `GET /api/orders/:id` | Create an order, list order history, or read order details | Signed in, with order access checked |
| `POST /api/stripe/create-payment-intent`, `POST /api/stripe/confirm-payment` | Prepare or verify payment for an order | Signed in |
| `POST /api/stripe/webhook` | Receive Stripe payment events | Stripe signature |
| `/api/admin/products`, `/api/admin/upload/images` | Manage catalog entries and image files | Admin |

## Shopper walkthrough

1. Open **Shop All**, search or filter the catalog, and open a product. Choose an available option and quantity, then add it to the cart.
2. Open the cart and proceed to checkout. Sign in or register when prompted. After sign-in, checkout opens the shipping step.
3. Pick a saved shipping address or enter a new one. The default saved address is filled in when there’s no address already in progress. Choose **Save this address for future orders** if you want to reuse it.
4. Select **Review Order**, check the items and total, then continue to the Stripe payment form. Use Stripe’s test card details when working in test mode.
5. The order confirmation page shows payment status. Once the backend verifies payment, it shows **Order complete** and a printable itemized receipt. To reopen it later, use **Order History → View Details → View Receipt**.

### What happens after the shopper clicks Pay

```mermaid
flowchart TD
    Cart["Cart and shipping address"] --> Order["API prices items from the catalog<br/>and creates a pending order"]
    Order --> Intent["API creates or reuses a Stripe PaymentIntent"]
    Intent --> Auth{"Stripe authorizes payment?"}
    Auth -->|"Customer must retry"| Retry["Show the payment error"]
    Auth -->|"Authorized"| Stock{"Can the API reserve stock?"}
    Stock -->|"No"| Cancel["Cancel the authorization"]
    Stock -->|"Yes"| Capture["Capture payment"]
    Capture --> Verify["API verifies payment and marks the order paid"]
    Verify --> Receipt["Confirmation shows Order complete<br/>and the printable receipt"]
```

Stripe authorizes the card before the API reserves stock. If stock sells out before reservation, the API cancels the authorization. Confirmation can show a pending state while Stripe and the API complete verification.

## Admin walkthrough

1. Sign in with an account that has `isAdmin: true` in the database, then open `/admin`. The API checks the admin role for catalog writes and uploads.
2. Use **All Products** to create or edit a product. Set its name, category, price, inventory, and product options, then save. Use the active toggle to control whether shoppers can see it.
3. Use **By Category** to find items by category and **Inventory Alerts** to review low-stock and out-of-stock products.
4. After an edit, open the storefront and check the product page. After a test purchase, compare the admin inventory count with the quantity sold.

For product image uploads, set `GCS_BUCKET_NAME`, `GOOGLE_CLOUD_PROJECT_ID`, and `GOOGLE_CLOUD_KEY_FILE` on the backend. The key file path must resolve from the backend’s working directory or be an absolute path. On Render, store the key as a secret file and use its runtime path. The app stores image URLs on products, so the storefront must be able to read the uploaded objects.

```mermaid
flowchart LR
    SignIn["Sign in as an admin"] --> Dashboard["Open /admin"]
    Dashboard --> Update["Create or update a product"]
    Dashboard --> Upload["Upload a product image"]
    Update --> DB[("MongoDB catalog")]
    Upload --> Cloud["Google Cloud Storage"]
    Cloud -->|"Image URL saved with product"| DB
    DB --> API["Catalog API"]
    API --> Store["Shopper sees the updated product"]
```

## Google sign-in and Stripe setup

### Google sign-in

In Google Auth Platform, create or select the **EM WholeSales Web application** OAuth client. Add the storefront origins you use under **Authorized JavaScript origins**:

- `http://localhost:3000`
- `https://em-wholesales-1.onrender.com`

Set the same client ID as `GOOGLE_CLIENT_ID` on the backend and `REACT_APP_GOOGLE_CLIENT_ID` on the frontend. Restart Express and restart or rebuild React after changing the values. A separate EM WholeSales OAuth project is already used so its sign-in branding is independent of Artist Hub.

The browser receives a Google ID token, and Express verifies it for this client ID before creating an app session. A first-time Google shopper can create a store account through the login page. An existing password account with the same email still signs in with its password. Shipping addresses come from the shopper’s store profile or what they enter at checkout.

[Google Identity setup guide](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)

### Stripe test payments

Set the matching test secret and publishable keys on the backend and frontend, respectively. For local webhook delivery, install the Stripe CLI and run this in a separate terminal:

```bash
stripe login
stripe listen \
  --events payment_intent.amount_capturable_updated,payment_intent.succeeded,payment_intent.canceled \
  --forward-to http://localhost:4000/api/stripe/webhook
```

Copy the signing secret printed by the CLI into `STRIPE_WEBHOOK_SECRET` in `backend/.env`, then restart Express. On Render, use the signing secret for the hosted Stripe webhook endpoint. Register the same events at `https://em-wholesales-api.onrender.com/api/stripe/webhook` or the equivalent URL for your API service.

[Stripe webhook guide](https://docs.stripe.com/webhooks) · [Stripe test cards](https://docs.stripe.com/testing)

## Build and test

From the repo root:

```bash
CI=false npm --prefix frontend run build
CI=true npm --prefix frontend test -- --watchAll=false
```

The production output is in `frontend/build`. If the React dev server reports an `allowedHosts` validation error, build with the intended local API URL and serve the output using the installed Express dependency:

```bash
CI=false REACT_APP_API_URL=http://localhost:4000/api PUBLIC_URL=/ npm --prefix frontend run build
node <<'NODE'
const express = require('express');
const path = require('node:path');
const app = express();
const build = path.resolve('frontend/build');
app.use(express.static(build));
app.get('*', (_req, res) => res.sendFile(path.join(build, 'index.html')));
app.listen(3000, 'localhost', () => console.log('http://localhost:3000'));
NODE
```

[Jest and React Testing Library tests](frontend/src/pages/OrderPages.test.js) cover order details with populated, legacy, and deleted product references, plus the receipt appearing after payment confirmation. Their API responses are mocked, so these tests run without MongoDB or Stripe credentials.

The [Jenkins pipeline](Jenkinsfile) uses a Jenkins NodeJS tool named `Node22` and runs frontend tests before building. Its build stage sets `CI=false` for the React build command so existing ESLint warnings remain visible without failing that stage.

## Deploy on Render

Use the same GitHub repository for both services. The Static Site serves the compiled React app. The Web Service runs Express for catalog requests, authentication, orders, and webhooks.

| Setting | Frontend Static Site | Backend Web Service |
| --- | --- | --- |
| Branch | `master` | `master` |
| Root Directory | `frontend` | Leave blank |
| Build Command | `npm ci && npm run build` | `npm ci && npm ci --prefix backend --ignore-scripts` |
| Publish Directory | `build` | |
| Start Command | | `npm --prefix backend run server` |
| Health Check Path | | `/api/health` |

On the frontend service, set `PUBLIC_URL=/`, `REACT_APP_API_URL=https://em-wholesales-api.onrender.com/api`, and the frontend Google and Stripe variables. Add a rule in **Redirects/Rewrites** with **Source** `/*`, **Destination** `/index.html`, and **Action** **Rewrite**. This keeps direct navigation to `/login`, product pages, and receipts on the requested route.

On the backend, set `CORS_ORIGIN=https://em-wholesales-1.onrender.com` and configure MongoDB, JWT, Stripe, Google, and any image-upload variables. If Atlas restricts inbound access, allow the backend’s Render outbound IP ranges. Render supplies the backend port. If your service URLs differ, use the actual API URL in the frontend build, the actual storefront origin in the backend CORS setting, and the actual API URL for the Stripe webhook.

After the deploy, open `/api/health` on the backend and `/products` on the storefront. A direct product URL should still load after refresh. Complete a Stripe test order and verify payment status, the receipt, and the stock change in admin.

[Render Web Services](https://render.com/docs/web-services) · [Render rewrites](https://render.com/docs/redirects-rewrites) · [Render outbound IPs](https://render.com/docs/outbound-ip-addresses)

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| API won’t start | Check that `backend/.env` is loaded, Atlas allows the connection, and the Stripe secret key is set. |
| API works directly but products don’t load in React | Check the frontend’s baked-in `REACT_APP_API_URL` and the backend’s `CORS_ORIGIN`. Enter only the URL in Render’s **Value** field, then rebuild React if its variable changed. |
| Refreshing `/login` or a product route opens the wrong page | Set the Static Site rule action to **Rewrite** and serve assets from `PUBLIC_URL=/`. |
| Google button is missing | Check `REACT_APP_GOOGLE_CLIENT_ID` and rebuild. If Google rejects the request, confirm the exact storefront origin is authorized and the backend uses the same ID. |
| Payment stays pending | Check the Stripe webhook URL, event subscriptions, and signing secret for the environment used. Open the order to check the payment status again. |

## Repository layout

| Path | Contents |
| --- | --- |
| [`frontend/src`](frontend/src) | React pages, shared components, Redux state, and API client |
| [`backend/server.js`](backend/server.js) | Express entry point, route mounting, and health check |
| [`backend/routes`](backend/routes) | Catalog, auth, cart, orders, profiles, admin, and Stripe endpoints |
| [`backend/models`](backend/models) | MongoDB schemas for users, products, and orders |
| [`backend/services/checkout.js`](backend/services/checkout.js) | Payment settlement and inventory reservation |
| [`Jenkinsfile`](Jenkinsfile) | CI installs, frontend tests, and build |

Built by [Luis Feliz](https://github.com/LuisFeliz3).
