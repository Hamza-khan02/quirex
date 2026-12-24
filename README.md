# Quirex

A real-estate web app where admins list properties and users browse and buy them. Each property has a photo gallery and a list of amenities (parking, lift, pool, ...) that the search can filter by. Users can book a site visit for the admin to confirm, compare up to three properties side by side, and pick up again from their recently viewed properties; sale listings have an EMI calculator that estimates the monthly loan payment. An AI property assistant ("Ask AI", powered by Claude) answers visitors' questions in chat: it searches the listings, explains them and works out EMIs and fair prices. Every property page has an AI Price Estimate: the usual price range of similar properties on the site, whether the asking price is below, within or above it and, on request, Claude's explanation in plain words; the admin's property form suggests a price the same way. The AI Home Planner designs a home for an empty plot or flat: give its size, which side the road or main door is on and the rooms wanted (and a photo of the place if you like), and Claude plans the layout. The site draws it as a furnished floor plan of each floor, with doors, windows, stairs and room sizes, and as a 3D model to turn around, with interior ideas, Vastu tips and a rough cost to build and furnish it. Land and flat listings link to it with their size filled in.

The admin dashboard has charts of deals and activity (purchase and rent requests, site visits, enquiries) per month for the last 6 or 12 months, and of today's listings by status; every chart can be switched to a table of the same numbers. Admins can feature up to 8 properties, which then lead the home page's Featured Properties, and download every admin list (properties, users, deals, requests, site visits, enquiries) as CSV or Excel.

Every property has a place in India: its state, city or district, an optional pincode and the area or locality. Search filters by state, city, pincode and area. The dropdowns list all 36 states and union territories and their districts, and places that have properties come first, with how many. Typing a pincode fills in its state and city. The area box suggests the area names already used on listings. Common and older names work too: Noida, Bangalore, Gurgaon, Bombay, Mohali. Prices are saved in US dollars and shown in Indian rupees as well (≈ ₹2.31 Cr, ≈ ₹45,000/month), at a rate updated twice a day. Admins can type a price in either currency, and visitors can search a price range in either.

Users who forget their password get a reset link by email. Users are also emailed when the admin approves or turns down their buy or rent request, and when a site visit is confirmed or can't go ahead, with the admin's note. The admin is emailed about each new buy or rent request and site visit, with the user's contact details. Emails go out through any SMTP mail service (Gmail, Brevo, Zoho...), see [Email](#4-email-optional).

The search results can be shown on a map (List / Map), with a price tag on each property; tags that would cover each other become one tag that zooms in. Each property page has a map of its place, with links for directions. Admins can pin a property's exact spot by clicking the map in the property form; a property without a pin is shown at the middle of its pincode or city, marked as approximate.

Property owners and agents have accounts of their own. They choose "Property owner" or "Agent" when they sign up (agents can add their agency and RERA registration number), and the admin checks them and marks them **Verified** from the Users page, which emails them. The admin lists a property under an owner or agent by picking them under "Listed by" in the property form. The property's page then shows who lists it, with a Verified badge or a note that they aren't verified yet, and search results say "Verified Agent · name". Logged-in visitors see the owner's or agent's phone number, with links to call or WhatsApp them, and users can send them a message from the page: the owner or agent gets it by email (replying answers the user) and under Messages, next to My Listings, where they see the properties listed under them. Changing their name, agency or RERA number takes the badge away until the admin checks again, and a blocked owner's or agent's properties show as listed by the site's team. Properties without an owner or agent are the team's, and questions about them still go through the Contact page.

The compare list and the recently viewed list are kept in the browser (localStorage), so they work without logging in; each account has its own recently viewed list.

- **Backend:** Express 5, MongoDB (Mongoose), JWT login, bcrypt password hashing (`Backend/`)
- **Frontend:** React 19, Vite, React Router, Bootstrap (`frontend/`)

## Requirements

- Node.js 20 or newer
- MongoDB running locally, or a MongoDB Atlas connection string

## Setup

### 1. Backend

```bash
cd Backend
npm install
cp .env.example .env
```

Edit `Backend/.env`:

| Variable | What it is |
| --- | --- |
| `PORT` | API port (default `9000`) |
| `MONGODB_URI` | MongoDB connection string |
| `CLIENT_URL` | Frontend URL allowed by CORS (default `http://localhost:5173`) |
| `JWT_SECRET` | Long random string that signs login tokens. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `JWT_EXPIRES_IN` | How long a login lasts (default `7d`) |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD` | Admin account created by `npm run seed:admin` |
| `ANTHROPIC_API_KEY` | Optional. Claude API key that turns on the AI assistant, see below |
| `USD_TO_INR` | Optional. Rupees for $1 (default `92.5`). Used until the live rate arrives, or when the rate service can't be reached |
| `EXCHANGE_RATE_URL` | Optional. Where the live dollar to rupee rate comes from (default: Frankfurter, free, no key). Set it empty to always use `USD_TO_INR` |

Create the admin account, then start the API:

```bash
npm run seed:admin
npm run dev        # or: npm start
```

### 2. Frontend

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Open <http://localhost:5173>.

Your business details (email, phone, address, social links) and the background photo of the home page's top section are set in `frontend/src/config/site.js`.

### 3. AI property assistant (optional)

The "Ask AI" button in the bottom corner opens a chat where visitors describe what they want ("2 bedroom flat in Pune under $1,500 with parking") and get matching listings with links and cards, explanations of a listing, EMI estimates and help with the site. It answers in the visitor's language, Hinglish included. It only reads data: it never books visits, sends requests or changes anything, and it is hidden on admin pages.

It uses Claude (model `claude-opus-5-5`) and shows up only when the API has Claude credentials:

1. Create an API key in the [Claude Console](https://platform.claude.com). Calls are billed to that account.
2. Add it to `Backend/.env` as `ANTHROPIC_API_KEY=...` and restart the API.

To use the credentials of `ant auth login` (the Anthropic CLI) on your own computer instead of a key, set `ASSISTANT_ENABLED=true`.

| Variable | What it is |
| --- | --- |
| `ANTHROPIC_API_KEY` | Claude API key. The assistant, the price estimate's "Explain with AI" button and the AI Home Planner are off without it |
| `ASSISTANT_ENABLED` | `true` to use other Claude credentials, `false` to turn them all off even with a key |
| `ASSISTANT_MODEL` | Claude model for all of them (default `claude-opus-5-5`). `claude-haiku-5-5` costs far less per question |
| `ASSISTANT_EFFORT` | `low` (default), `medium` or `high`. Higher effort thinks longer, answers more slowly and costs more |
| `ASSISTANT_RATE_LIMIT_MAX` | Questions allowed per IP every 15 minutes (default 30), and as many price explanations |
| `PLANNER_EFFORT` | Effort for the AI Home Planner: `medium` (default), `low` or `high` |
| `PLANNER_RATE_LIMIT_MAX` | Home plans allowed per IP every 15 minutes (default 10) |

How it works: [Backend/utils/assistant.js](Backend/utils/assistant.js) sends the conversation to Claude with five tools from [Backend/utils/assistantTools.js](Backend/utils/assistantTools.js): `search_properties` (the same search as the listing page), `get_property_details`, `calculate_emi` (the same formula as the EMI calculator), `market_overview` and `estimate_price` (the property page's price estimate). The server runs the tools against MongoDB, checks every tool input before running it, and allows at most five calls to Claude per question. The answer streams to the browser as it is written, and closing the chat cancels the request. If Claude's safety checks decline a request, it is retried on a fallback model (`fallbacks: "default"`).

**AI Price Estimate.** Each property page that is still for sale or rent has a card with the usual price of similar properties on the site: the same listing and property type, in the same city, or anywhere in the state when the city has fewer than 3. They are compared per square foot (preferring ones of about the same size), or, for a house or flat without an area, with ones that have as many bedrooms. The usual range is the middle half of their prices, reaching at least 10% either side of the median. The card says whether the asking price is below, within or above it and by how much, shows the range as a bar with the asking price on it, says how sure the estimate is, and lists the properties it is based on, sold and rented ones included. The server works the numbers out ([Backend/utils/priceEstimate.js](Backend/utils/priceEstimate.js)), so they need no Claude credentials. With credentials, an "Explain with AI" button asks Claude to explain the estimate in a few sentences, using only those numbers. Each explanation is kept for 12 hours, so the same estimate isn't paid for twice. The admin's property form shows the same estimate as a suggested price, with a button that fills in its middle.

**AI Home Planner.** The [AI Home Planner](frontend/src/components/landingComponents/HomePlanner.jsx) page (`/home-planner`, "AI Planner" in the navbar) takes an empty plot (12 to 150 ft a side, up to 15,000 sq ft and 3 floors) or an empty flat (up to 6,000 sq ft): its width and depth, the side the road or main door is on, the floors, bedrooms and bathrooms, extras such as parking, a puja room or a study, the interior style, the budget, whether to follow Vastu, notes, and optionally a photo of the place. Anyone can fill it in; designing needs an account, and the form is kept in the browser across the login. Land and flat listings have a card that opens the planner with their size worked out from their area.

[Backend/utils/homePlanner.js](Backend/utils/homePlanner.js) sends Claude the details (and the photo, which is not saved) and asks for the plan as JSON in a fixed schema. Claude doesn't give coordinates: it splits each floor into rows from the front to the back, each row into cells from left to right and each cell into rooms, with their sizes in feet, the side of each room's door, the entrance, and the words: a title, a summary, interior ideas with colours, Vastu tips and notes. The server works out where every room is, evens out sizes that are a little off and checks the plan: the sizes add up, every room is big enough to use, the bedrooms, bathrooms and extras asked for are there, and the staircase is in the same place on every floor. A plan with problems goes back to Claude once with the problems listed; what still doesn't fit is shown as a note above the plan. The browser draws the plan ([frontend/src/components/planner/](frontend/src/components/planner/)): furniture, doors and windows are placed by the site, the 2D plan is an SVG that downloads as SVG or PNG or prints, and the 3D view uses [three.js](https://threejs.org), loaded only when it is opened. The rough cost is the built-up area times rates per square foot for each budget, set in [frontend/src/config/planner.js](frontend/src/config/planner.js). A plan takes one to two minutes; the last one is kept in the browser.

### 4. Email (optional)

The site sends password reset links, and tells users about decisions on their requests and visits, through an SMTP mail service. Add its details to `Backend/.env` and restart the API.

With Gmail (free, about 500 emails a day):

1. Turn on 2-Step Verification for the Google account, then create an app password at <https://myaccount.google.com/apppasswords>.
2. Set `SMTP_HOST=smtp.gmail.com`, `SMTP_PORT=465`, `SMTP_USER=` the Gmail address and `SMTP_PASS=` the 16-letter app password (not the account password).

Brevo, Zoho, Mailgun, Amazon SES and most web hosts work the same way: copy the SMTP host, port, login and password from their settings, and set `MAIL_FROM` to a sender address they have verified.

| Variable | What it is |
|----------|------------|
| `SMTP_HOST` | The mail server, for example `smtp.gmail.com`. No emails are sent without it |
| `SMTP_PORT` | `465` (TLS from the start) or `587` (STARTTLS). Default `587` |
| `SMTP_USER`, `SMTP_PASS` | The login for the mail server |
| `MAIL_FROM` | Optional. The sender, such as `Dream House <hello@example.com>` (default: the site name and `SMTP_USER`) |
| `SMTP_SECURE` | Optional. `true` or `false` to override the choice made from the port |
| `APP_URL` | Optional. The website's address used in links in emails (default: the first `CLIENT_URL`) |
| `SITE_NAME` | Optional. The name in emails (default `Dream House`) |
| `ADMIN_NOTIFY_EMAIL` | Optional. Where news of new requests and visits goes, several separated by commas (default: every admin account's email; set this if that isn't a real inbox). `off` sends none |

Without `SMTP_HOST`, nothing is sent. While developing, each email is printed in the API's console instead, so you can open a reset link from there. With `NODE_ENV=production`, the Forgot password page says that reset by email isn't set up yet.

A reset link works once, for 60 minutes. Using it logs the account out on every device. At most one reset email per minute goes to an account, and the page answers the same whether or not an account uses the email.

The admin hears about a user's request or visit for a property once every 30 minutes at most (asking, cancelling and asking again sends one email), and about 10 at most from one user an hour, so nobody can flood the inbox or use up the mail service's daily limit (about 500 emails for Gmail).

## Scripts

| Folder | Command | Does |
| --- | --- | --- |
| `Backend` | `npm run dev` | Start the API with auto-reload |
| `Backend` | `npm start` | Start the API |
| `Backend` | `npm run seed:admin` | Create or reset the admin account from `.env` |
| `frontend` | `npm run dev` | Start the dev server |
| `frontend` | `npm run build` | Production build into `frontend/dist` |
| `frontend` | `npm run lint` | Run ESLint |
| `Backend` | `npm test` | Run the API tests |
| `e2e` | `npm test` | Run the browser tests |

## Tests

Both test suites need MongoDB running locally. They create their own databases named `quirex_test_*`, upload images to temporary folders, and delete everything afterwards. Your `quirex` database and `Backend/uploads` folder are never touched. To use a different MongoDB, set `TEST_MONGODB_URL` (for example `mongodb://127.0.0.1:27018`).

**API tests** (`Backend/test/`) start the API and call it over HTTP. They cover registration, login and roles, injection attempts, uploads and photo galleries, buying and renting, concurrent approvals, site visits, amenities, search and filters, reviews, the wishlist, featured properties, the dashboard's chart numbers, CSV and Excel exports, places in India (states, cities, pincodes, searching by them, the map list, older properties), the dollar to rupee rate (against a fake rate service), password reset and the emails users and the admin get (against a fake mail server, so nothing is really sent), owner and agent accounts (verification, listing properties under them, messages from users and who may read them), price estimates (the usual range, the verdict, comparing in the city or the state, by area or by bedrooms, and Claude's explanation, kept for the next visitor), the AI Home Planner (checking the form, laying out and checking Claude's plan, sending it back when it doesn't fit, the photo), rate limits, CORS, image storage on Cloudinary (against a fake Cloudinary server, so no account is needed), and the AI assistant (against a fake Claude API, so no key is needed and nothing is billed).

```bash
cd Backend
npm test
```

**Browser tests** (`e2e/`) start the API, the Vite dev server and a headless browser, and click through the site as a visitor, a user, an agent and an admin. They need the `Backend` and `frontend` dependencies installed. On Windows they use Microsoft Edge; elsewhere, install Chromium once with `npx playwright-core install chromium`, or set `PLAYWRIGHT_CHANNEL` to `chrome` or `msedge`. Screenshots are saved to `e2e/test-results/`.

```bash
cd e2e
npm install
npm test
```

**GitHub Actions** ([.github/workflows/ci.yml](.github/workflows/ci.yml)) runs the API tests, the frontend lint and build, and the browser tests on every pull request and every push to `main`.

## API

All routes are under `/api`. Every response looks like `{ code, message, data }`, and the HTTP status matches `code`.

Logged-in requests send `Authorization: Bearer <token>`, using the token returned by `/api/login`.

| Method | Route | Who |
| --- | --- | --- |
| POST | `/user-register` | Anyone (multipart, `profile` image required). `accountType` is `user` (buys or rents, the default), `owner` or `agent`; agents can send `agency` and `reraNumber`, both optional |
| POST | `/login` | Anyone. Returns `{ token, user }` |
| POST | `/forgot-password` | Anyone. `{ email }`; emails a reset link if an account uses it. Answers the same either way; `503` when email isn't set up in production |
| POST | `/reset-password` | Anyone. `{ token, password }`; the token from the emailed link. Logs out every earlier login |
| GET | `/health` | Anyone. `{ database: "connected" }` when the API and database are up |
| GET | `/property-list` | Anyone. Search and filter, see below |
| GET | `/property/:id` | Anyone. One property with `status`, `rating` and `lister` (see below); logged-in viewers also get the lister's phone number (`lister.contact`) |
| GET | `/property/:id/price-estimate` | Anyone. The AI Price Estimate: `{ available: true, low, mid, high, perSqFt, price, verdict, difference, method, scope, place, count, confidence, basis, similar, explainable }`, prices in dollars rounded to three figures, `verdict` `below`, `within` or `above` the usual range and `difference` the percent from `mid`; or `{ available: false, reason, message }`, `reason` being `no-place`, `no-size` or `too-few` |
| POST | `/property/:id/price-estimate/explain` | Anyone. `{ text }`: Claude's explanation of the estimate. `409` without an estimate, `502` when Claude declines, `503` when the AI is off or fails. Rate limited like the assistant |
| POST | `/home-planner` | Logged in. The AI Home Planner, as JSON or multipart: `kind` (`plot` or `flat`), `width` and `depth` in feet, `facing` (the side the road or main door is on: `north`, `east`, `south` or `west`), `floors` (plots, 1 to 3), `bedrooms` and `bathrooms` (1 to 6), `extras` (any of `parking`, `garden`, `puja`, `study`, `dining`, `balcony`, `store`, `utility`; parking and garden for plots only), `style` (`modern`, `traditional`, `minimal` or `luxury`), `budget` (`basic`, `standard` or `premium`), `vastu`, `notes` (up to 300 characters) and an optional `photo` (JPG, PNG, WEBP or GIF, not saved). Returns `{ plan }`: each floor's rooms with their place and size in feet (`x` from the left and `y` from the front), the areas, the entrance, the words and `warnings` for what didn't fit. `400` for a wrong form or rooms that can't fit, `502` when Claude declines or can't make a plan that fits, `503` when the AI is off or fails. `PLANNER_RATE_LIMIT_MAX` plans per IP every 15 minutes |
| GET | `/property-batch` | Anyone. `?ids=a,b,c` (at most 12): those properties in that order, shaped like `/property-list` items; deleted ones are left out |
| GET | `/property-map` | Anyone. The same filters as `/property-list`. Returns `{ items, total, unplaced, limited }`: up to 500 matching properties, each with a `mapPoint`. `unplaced` counts the matches with no known place |
| GET | `/locations/states` | Anyone. India's 36 states and union territories: `[{ name, listings, lat, lng }]`. `listings` counts the site's properties there |
| GET | `/locations/cities` | Anyone. `?state=`: its cities and districts, `[{ name, aka, listings, lat, lng }]`. `aka` holds common or new names, such as `["Noida"]` for Gautam Buddha Nagar |
| GET | `/locations/pincodes` | Anyone. `?state=&city=`: `[{ pincode, areas, listings, lat, lng }]`. `areas` are the post offices' names |
| GET | `/locations/pincode/:pincode` | Anyone. Where a pincode is: `[{ pincode, state, city, areas, lat, lng }]`, one entry per district it serves; 404 when unknown |
| GET | `/locations/search` | Anyone. `?q=` (2 letters or more; digits search pincodes from 3) and `?limit=` (up to 20, default 10): matching cities, states, areas and pincodes, each with `listings`. Places with properties come first |
| GET | `/locations/localities` | Anyone. `?state=&city=`, both optional: `[{ name, listings }]`, the area names written on the site's properties there, the most listed first |
| GET | `/exchange-rate` | Anyone. `{ base: "USD", quote: "INR", rate, date, live }`: rupees for $1. `live` is false, and `date` null, while the fixed `USD_TO_INR` is used |
| GET | `/property/:id/reviews` | Anyone |
| POST | `/property/:id/reviews` | Users. `{ rating: 1-5, comment? }`; posting again updates your review |
| POST | `/delete-review` | The review's author, or an admin |
| POST | `/contact` | Anyone. `name`, `email`, `message`, optional `propertyId` |
| PUT | `/user-update` | Logged in (own profile; password and picture optional). Agents can change `agency` and `reraNumber`. A verified owner or agent who changes their name, agency or RERA number is no longer verified |
| POST | `/property/:id/message` | Users. `{ message }` (up to 1000 characters) to the property's owner or agent, with the user's name, email and phone; they are emailed, and replying answers the user. `409` when the site's team lists the property |
| GET | `/my-listings` | Owners and agents. `{ account, items }`: how buyers see them (`verified` as it is now) and the properties listed under them, each with `messages` and `unreadMessages` |
| GET | `/my-messages` | Owners and agents. Messages users sent them, newest first, with `propertyTitle` |
| POST | `/my-message-read` | Owners and agents. `{ _id, isRead }` for one of their messages |
| POST | `/delete-my-message` | Owners and agents. `{ _id }` of one of their messages |
| POST | `/buy` | Users. Sends a request to buy (sale listing) or rent (rental); the admin is emailed and approves it |
| GET | `/my-requests` | Users. Their requests and the admin's decisions |
| POST | `/cancel-request` | Users. `{ _id }` of their own pending request |
| POST | `/user-bought-list` | Logged in. Properties they bought or rented |
| POST | `/wishlist-toggle` | Users. `{ propertyId }`; saves or removes it, returns `{ saved }` |
| GET | `/wishlist` | Users. Saved properties |
| GET | `/property/:id/booked-slots` | Anyone. `?date=YYYY-MM-DD`; returns `{ slots, booked }`, the visit times and the ones already taken |
| POST | `/visit-request` | Users. `{ propertyId, date: "YYYY-MM-DD", slot: "HH:MM", message? }`; books a site visit for the admin to confirm; the admin is emailed. One upcoming visit per user and property, one per property and time |
| GET | `/my-visits` | Users. Their visits; optional `?propertyId=` |
| POST | `/cancel-visit` | Users. `{ _id }` of their own upcoming visit |
| GET | `/admin-visit-list` | Admin. Optional `?status=pending` (or confirmed, declined, cancelled) |
| POST | `/admin-confirm-visit` | Admin. `{ _id, note? }`; the note is shown to the user. The user is emailed |
| POST | `/admin-decline-visit` | Admin. `{ _id, note? }`; declines a pending visit or calls off a confirmed one. The user is emailed |
| GET | `/admin-dashboard` | Admin. Counts (`totalUsers` counts buyers, owners and agents; `unverifiedListers` the owners and agents waiting to be verified), recent deals and recent enquiries |
| GET | `/admin-stats` | Admin. Numbers for the dashboard's charts: `?months=` (1-24, default 12) and `?tz=` (a time zone such as `Asia/Kolkata`, default UTC; months start at midnight there). Returns `months` (`"YYYY-MM"`, oldest first) and, per month, `sold`, `rented`, `salesValue`, `requests`, `visits`, `enquiries` and `users`; plus `listings` today (`available`, `sold`, `rented`) |
| GET | `/admin-export/:dataset` | Admin. Downloads `properties`, `users`, `deals`, `requests`, `visits` or `enquiries` as a spreadsheet: `?format=csv` (default) or `xlsx`, and `?tz=` for the dates. CSV files are UTF-8 with a byte order mark, and text that starts like a formula (`=`, `+`, `-`, `@`) gets a leading `'` so spreadsheets don't run it. Errors come back as the usual JSON |
| POST | `/admin-feature-property` | Admin. `{ _id, featured: true \| false }`; puts the property on the home page's Featured Properties or takes it off. At most 8 at once (409 past that) |
| GET | `/admin-request-list` | Admin. Optional `?status=pending` (or approved, rejected, cancelled) |
| POST | `/admin-approve-request` | Admin. `{ _id }`; sells or rents the property and rejects other pending requests for it. Each of those users is emailed |
| POST | `/admin-reject-request` | Admin. `{ _id, note? }`; the note is shown to the user. The user is emailed |
| POST | `/add-property` | Admin (multipart, `pic` cover image required; `gallery` takes up to 8 extra photos; `amenities` sent once per amenity; `featured` `"true"` features it). `state`, `city` and `pincode` (6 digits) place it; they are checked against India Post's directory, and a pincode alone is enough. Without them the place is worked out from `location` where it can be. `lat` and `lng` pin the exact spot (within India). `listedBy` is the id of the owner or agent it is listed for (not blocked), or empty for the site's team |
| PUT | `/update-property` | Admin (multipart with `_id`; `pic` optional; `gallery` adds photos and `removeGallery`, sent once per photo name, removes them; `amenities` replaces the list, so sending none clears it; `featured` `"true"` or `"false"`, left out keeps the current setting). `state`, `city` and `pincode` change the place, an empty `pincode` clears it; left out, the place stays. `lat` and `lng` both empty remove the pin. `listedBy` changes who it is listed for (empty: the site's team); left out, it stays |
| POST | `/admin-price-estimate` | Admin. `{ listingType, propertyType, state, city, area, bedrooms, price?, excludeId? }`: the price estimate for the property form, shaped like `/property/:id/price-estimate`. `excludeId`, the property being edited, is left out of the comparison |
| POST | `/delete-property` | Admin |
| GET | `/admin-sold-list` | Admin |
| POST | `/delete-sold-item` | Admin |
| GET | `/admin-user-list` | Admin. Buyers, owners and agents. `?type=` narrows it to `user`, `owner`, `agent` or `lister` (owners and agents); owners and agents carry `listings`, how many properties are listed under them |
| POST | `/admin-toggle-block` | Admin. `{ _id, isBlocked }`; blocked users can't log in, and a blocked owner's or agent's properties show as the team's |
| POST | `/admin-verify-user` | Admin. `{ _id, verified }` for an owner or agent: the Verified badge on their properties. They are emailed when verified |
| GET | `/admin-contact-list` | Admin |
| POST | `/admin-contact-read` | Admin. `{ _id, isRead }` |
| POST | `/delete-contact` | Admin |
| GET | `/assistant/status` | Anyone. `{ enabled }`: whether the AI assistant is on |
| POST | `/assistant/chat` | Anyone (a login token is optional). `{ messages: [{ role: "user" \| "assistant", content }] }`, ending with the question. The answer streams back as newline-delimited JSON events: `status`, `text`, `rewind`, `refusal`, `properties`, then `done` or `error` |

### Searching properties

`GET /api/property-list` takes these optional query parameters:

| Parameter | Meaning |
| --- | --- |
| `q` | Text matched against title, area, city, state, pincode and description |
| `state` | A state or union territory, in any letter case |
| `city` | A city or district of `state`, or a common name such as `Noida` |
| `pincode` | A 6-digit pincode |
| `location` | Text matched against the area, city, state and pincode; common city names (`Bangalore`) find their district |
| `listingType` | `sale` or `rent` |
| `propertyType` | `house`, `flat`, `shop` or `land` |
| `minPrice`, `maxPrice` | Price range in dollars (monthly rent for rentals) |
| `minPriceInr`, `maxPriceInr` | The price range in rupees instead, converted at the site's rate to the cent, as the property form converts a price typed in rupees. Given with `minPrice` or `maxPrice`, the narrower bound applies |
| `bedrooms` | Minimum number of bedrooms |
| `amenities` | Comma-separated, e.g. `parking,pool`: only properties that have all of them. One of `parking`, `lift`, `power-backup`, `security`, `gym`, `pool`, `garden`, `furnished`, `air-conditioning`, `pet-friendly` |
| `available` | `true` hides sold and rented properties |
| `featured` | `true` shows only featured properties |
| `sort` | `newest` (default), `featured` (featured first, most recently featured first, then newest), `price_asc` or `price_desc` |
| `page`, `limit` | Pagination; `limit` defaults to 12, at most 50 |

It responds with `{ items, total, page, pages, limit }`. Each item has `status` (`available`, `sold` or `rented`), `featured`, `rating` (`{ average, count }`), its place (`location`, `city`, `state`, `pincode`, and `lat`/`lng` when pinned) and `mapPoint` (`{ lat, lng, approximate, level }`: the pin, or else the middle of its pincode, city or state, or `null`). When the request carries a login token, items also say whether that user saved the property (`isSaved`) or has a pending request for it (`hasPendingRequest`); for admins, `pendingRequests` counts the requests waiting for a decision. `lister` is the owner or agent the property is listed for, `{ _id, name, type, agency, reraNumber, profile, verified, memberSince }`, or `null` when the site's team lists it.

### Upgrading an existing database

Older versions stored price and area as text, and used "area" for the number of bedrooms. When the server starts, it converts any such properties once: prices become numbers, small area values move to `bedrooms` (larger ones are kept as square feet), and properties get the type `house` and listing `sale`. Check the converted listings in the admin panel afterwards.

Properties saved before places existed get a state and city worked out from their location text ("Kothrud, Pune" becomes Pune, Maharashtra), once, when the server starts. Those it can't place keep empty fields; the edit form asks for a state and city when they are next saved.

### Places and exchange rates

The states, districts and pincodes come from India Post's All India Pincode Directory, published on data.gov.in under the [Government Open Data License – India](https://data.gov.in/government-open-data-license-india). They are stored in `Backend/data/india-locations.json.gz` (about 1 MB). To rebuild that file from a newer copy of the directory (the CSV from data.gov.in), run:

```bash
cd Backend
node scripts/buildLocations.js path/to/pincode-directory.csv
```

The dollar to rupee rate comes from [Frankfurter](https://frankfurter.dev), a free service that publishes central banks' reference rates. The server asks for it when it starts and every 12 hours.

### Maps

The maps use [Leaflet](https://leafletjs.com) (BSD-2-Clause license), loaded only on pages that show a map, and map pictures ("tiles") from [OpenStreetMap](https://www.openstreetmap.org/copyright). OpenStreetMap's own tile servers are free but meant for light use ([tile usage policy](https://operations.osmfoundation.org/policies/tiles/)). For a busy site, take tiles from a tile provider instead (several have a free plan) by setting these in `frontend/.env` before building:

| Variable | Description |
|----------|-------------|
| `VITE_MAP_TILE_URL` | Optional. The provider's tile address, such as `https://tiles.example.com/{z}/{x}/{y}.png?key=...` (default: OpenStreetMap) |
| `VITE_MAP_ATTRIBUTION` | Optional. The credit line the provider asks for, shown in the map's corner |

Uploaded images are served from `/img/<filename>`. They must be JPG, PNG, WEBP, GIF or AVIF, up to 5 MB.

## Deployment

The usual free setup is MongoDB Atlas for the database, Cloudinary for uploaded images, Render for the API and Vercel for the frontend. You need an account on each.

### 1. Database: MongoDB Atlas

1. Create a free cluster at <https://www.mongodb.com/atlas>.
2. Under **Database Access**, add a database user with a password.
3. Under **Network Access**, allow access from anywhere (`0.0.0.0/0`), because Render's IP addresses change.
4. Click **Connect > Drivers** and copy the connection string. Put the user's password in it and add the database name, for example `mongodb+srv://user:password@cluster0.xxxxx.mongodb.net/quirex`.

### Images: Cloudinary

Render's free plan wipes the server's disk on every deploy and restart, so uploaded images must be stored elsewhere.

1. Create a free account at <https://cloudinary.com>.
2. In the dashboard, open **Settings > API Keys** and copy the **API environment variable**. It looks like `cloudinary://123456789012345:abcdEFGH...@your-cloud-name`.
3. Use it as `CLOUDINARY_URL` in the next step. Images then go to a `quirex` folder in your Cloudinary media library (set `CLOUDINARY_FOLDER` to change it).

You can also put `CLOUDINARY_URL` in `Backend/.env` to use Cloudinary while developing locally. Images uploaded before it was set stay in `Backend/uploads` and keep working.

### 2. API: Render

1. Push this repository to GitHub.
2. In Render, choose **New > Blueprint** and pick the repository. It reads [render.yaml](render.yaml).
3. When asked, set `MONGODB_URI` to the Atlas connection string and `CLOUDINARY_URL` to the Cloudinary value. Leave `CLIENT_URL` as `http://localhost:5173` for now; you will change it after step 3.
4. When the deploy finishes, open `https://<your-service>.onrender.com/api/health`. It should show `"database": "connected"` and `"storage": "cloudinary"`.
5. Create the admin account in the new database from your computer:

   ```bash
   cd Backend
   MONGODB_URI="<atlas connection string>" ADMIN_PASSWORD="<a strong password>" npm run seed:admin
   ```

   (In PowerShell, set the variables first with `$env:MONGODB_URI="..."` and `$env:ADMIN_PASSWORD="..."`.)

### 3. Frontend: Vercel

1. In Vercel, choose **Add New > Project**, import the repository and set **Root Directory** to `frontend`. Vercel detects Vite.
2. Add the environment variables `VITE_API_BASE_URL` and `VITE_IMAGE_BASE_URL`, both set to your Render URL (for example `https://quirex-api.onrender.com`), then deploy.
3. [frontend/vercel.json](frontend/vercel.json) sends every path to `index.html`, so refreshing a page such as `/property/123` works.

### 4. Connect them

In Render, set `CLIENT_URL` to your Vercel URL (for example `https://quirex.vercel.app`). Separate several URLs with commas. Save, and Render redeploys.

### Things to know

- **Set `CLOUDINARY_URL` on Render.** Without it, images are saved on the server's disk, which the free plan wipes on every deploy and restart, so property and profile pictures disappear. (On a paid plan you could instead attach a disk and point `UPLOAD_DIR` at it.)
- **The free Render instance sleeps** after about 15 minutes without traffic, so the first request after that takes up to a minute.
- **Rate limits:** login, register and contact allow `RATE_LIMIT_MAX` attempts (default 20) per IP every 15 minutes. `TRUST_PROXY=1` (already set in render.yaml) lets the limit see each visitor's own IP.
- **Email:** set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS` (and `MAIL_FROM` if your mail service needs a verified sender) on Render, or Forgot password won't work and users get no emails. See [Email](#4-email-optional).
- **Maps:** for more than light traffic, set `VITE_MAP_TILE_URL` and `VITE_MAP_ATTRIBUTION` on Vercel (see [Maps](#maps)).
- **AI assistant:** set `ANTHROPIC_API_KEY` on Render to turn it on, along with the price estimate's "Explain with AI" button and the AI Home Planner. Each question and each new explanation is a paid Claude API call; `ASSISTANT_RATE_LIMIT_MAX` limits how many one IP can ask for. The price estimates themselves cost nothing. A home plan is one or two calls with a long answer (the whole plan as JSON), so it costs more than a question; `PLANNER_RATE_LIMIT_MAX` limits how many one IP can design.
- **`JWT_SECRET`** is required when `NODE_ENV=production`; the blueprint generates one. Changing it logs everyone out.
