# App Privacy answers for App Store Connect (M2 step 13, #42)

Drafted 2026-12-09 from the claims table in `docs/plans/m2.md` (step 13) and the privacy policy
(`site/personvern.html`). You enter them in App Store Connect › the app › App Privacy (step 15).
Apple's terms: data is **collected** when it leaves the phone and is kept longer than it takes to
answer the request. It is **linked to the user** when it is tied to their identity, through an
account, a **device ID** or other details. **Tracking** means linking it with other companies' data
for advertising, or sharing it with data brokers.

**Data collection:** Yes, we collect data from this app.

| Apple's data type | What it is in Kring | Purpose | Linked to the user? | Tracking? |
|---|---|---|---|---|
| Location › **Precise Location** | The centre of each place you add (lat/lon to about 1 m), with its radius. Kring never reads the phone's location; these are points you choose. | App Functionality | **Yes**: tied to the random device ID | No |
| User Content › **Other User Content** | The name you give each place («Hjemme», «Skolen»). | App Functionality | **Yes**: tied to the device ID | No |
| Identifiers › **Device ID** | The random device ID Kring creates at «Kom i gang», and the Expo push token. | App Functionality | **Yes** | No |
| Usage Data › **Product Interaction** | (a) «Feil plassering?»: which incident at which place; (b) the daily counters of digest and incident opens, which hold no device ID. | (a) App Functionality; (b) Analytics | (a) **Yes**; (b) **No** | No |
| Search History | What you type into the address search, cached 30 days on the server with no device ID. | App Functionality | **No** | No |

Not collected (answer «no» or leave unticked): Contact Info (name, email, phone, address),
Health & Fitness, Financial Info, Sensitive Info, Contacts, Browsing History, Purchases, Coarse
Location (the phone's location is never read), Photos or Videos, Audio, Gameplay, Customer Support,
Diagnostics (no crash or performance SDK; the server logs
hold no IP addresses and are not tied to a user), Other Data, Advertising Data, User ID (no account).

**Why «linked» although we don't know who you are:** Apple counts a device ID as a link, so the
places, their names and «Feil plassering?» are «linked to you» in Apple's sense. The app's claim
«Vi vet ikke hvem du er» is still true: there is no name, email, phone number, account or IP
address on the server. Answering «not linked» would be wrong by Apple's definition, and Sivil's
listing shows that parents read these labels.

**Your call before entering them:** whether the place centres should be declared as Precise
Location (my reading: they have the resolution Apple's definition names) or only as Other User
Content. I recommend Precise Location: it is the stricter answer, and it can't be read as hiding
that Kring stores home and school locations.
