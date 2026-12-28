# SMMS Backend — API Testing Guide (Postman)

Ye guide [smms-backend.postman_collection.json](./smms-backend.postman_collection.json) ki saari **38 APIs** ko step-by-step test karne ke liye hai.

**Setup (Ek baar):**
1. Postman mein `postman/smms-backend.postman_collection.json` import karo.
2. Collection **Variables** tab mein `adminPassword` (apna `.env` wala seeded admin password) daalo.
3. Terminal mein MySQL + Redis (`docker compose up -d`), migration (`npx prisma migrate dev --name add_organization_integrations`), API server (`npm run dev`), aur worker (`npm run worker`) chalu rakho.

---

## 01 - Health

### 1. Health Check
`GET /health`
- **Kis liye:** Server chal raha hai ya nahi check karne ke liye.
- **Kaise test karein:** Koi token ya body nahi chahiye, seedha Send dabao.
- **Expected:** `200 OK` aur `{ "status": "ok" }`.

---

## 02 - Auth

### 2. Register Customer
`POST /api/v1/auth/register`
- **Kis liye:** Naye customer ka signup karta hai (`PENDING` status ke saath).
- **Kaise test karein:** Body mein `name`, `email`, `password` (min 8 chars) bhejo.
- **Expected:** `201 Created`. Iske baad turant login karoge to `403 waiting for admin approval` aayega.
- **Note:** Rate limit laga hai (1 ghante mein max 5 requests).

### 3. Admin Login
`POST /api/v1/auth/login`
- **Kis liye:** Seeded Super Admin login karke JWT `accessToken` lene ke liye.
- **Kaise test karein:** Collection variables mein `adminEmail` aur `adminPassword` set karke Send dabao.
- **Expected:** `200 OK`. Test script automatically `{{adminToken}}` save kar deti hai.

### 4. Customer Login
`POST /api/v1/auth/login`
- **Kis liye:** Approved customer ko login karke `accessToken` + `refreshToken` dene ke liye.
- **Kaise test karein:** Pehle admin se customer approve karwao, phir Send dabao. Is request mein header `x-client-type: mobile` already laga hai taaki `refreshToken` body mein mile.
- **Expected:** `200 OK`. Test script `{{customerToken}}` aur `{{customerRefreshToken}}` auto-save kar deti hai.

### 5. Refresh Token
`POST /api/v1/auth/refresh`
- **Kis liye:** Purane `refreshToken` se naya `accessToken` + naya `refreshToken` rotate karne ke liye.
- **Kaise test karein:** Customer Login ke baad seedha Send dabao (`{{customerRefreshToken}}` body mein jayega).
- **Expected:** `200 OK`, dono tokens auto-update ho jaate hain. Ek hi token dobara use karoge to `401` aayega (security protection).

### 6. Get Me (Customer)
`GET /api/v1/auth/me`
- **Kis liye:** Current logged-in token valid hai ya nahi aur user ki `userId` / `organizationId` / `isSuperAdmin` dekhne ke liye.
- **Kaise test karein:** `{{customerToken}}` Bearer auth auto-set hai, seedha Send dabao.
- **Expected:** `200 OK` aur `data` mein auth info.

### 7. Logout
`POST /api/v1/auth/logout`
- **Kis liye:** Customer ka session (poori refresh token family) revoke karne ke liye.
- **Kaise test karein:** Body mein `{{customerRefreshToken}}` auto-set rehta hai, seedha Send dabao.
- **Expected:** `200 OK` (`Logged out`). Iske baad usi `refreshToken` se **Refresh Token** API hit karoge to `401` aayega.

---

## 03 - Admin Customers (Requires `{{adminToken}}`)

### 8. List Customers
`GET /api/v1/admin/customers?page=1&limit=20`
- **Kis liye:** Saare registered customers ki paginated list dekhne ke liye (status filter optional).
- **Kaise test karein:** Admin Login ke baad Send dabao. `status=PENDING` query param enable karke sirf pending customers dekh sakte ho.
- **Expected:** `200 OK`. Pehle customer ki ID auto-save ho jaati hai `{{customerId}}` mein.

### 9. Get Customer By ID
`GET /api/v1/admin/customers/:id`
- **Kis liye:** Kisi ek customer ki full detail aur approval history dekhne ke liye.
- **Kaise test karein:** List Customers ke baad `{{customerId}}` auto-set hota hai, seedha Send dabao.
- **Expected:** `200 OK` with customer details.

### 10. Update Customer
`PATCH /api/v1/admin/customers/:id`
- **Kis liye:** Admin dwara customer ka `name` ya `email` edit karne ke liye.
- **Kaise test karein:** Body mein `name` ya `email` (ya dono) bhejo aur Send dabao.
- **Expected:** `200 OK` (`Customer updated`).

### 11. Approve Customer
`PATCH /api/v1/admin/customers/:id/approve`
- **Kis liye:** `PENDING` ya `REJECTED` customer ko `APPROVED` karne ke liye taaki wo login kar sake.
- **Kaise test karein:** `{{customerId}}` set hone ke baad seedha Send dabao (body required nahi hai).
- **Expected:** `200 OK` (`Customer approved`). Ab customer login kar payega.

### 12. Reject Customer
`PATCH /api/v1/admin/customers/:id/reject`
- **Kis liye:** `PENDING` customer registration reject karne ke liye.
- **Kaise test karein:** Optional body `{ "reason": "..." }` bhejo aur Send dabao.
- **Expected:** `200 OK` (`Customer rejected`). Rejected customer login nahi kar sakega.

### 13. Suspend / Reactivate Customer
`PATCH /api/v1/admin/customers/:id/status`
- **Kis liye:** Approved customer ko `SUSPENDED` karne ya suspended ko wapas `APPROVED` karne ke liye.
- **Kaise test karein:** Body mein `{ "status": "SUSPENDED" }` ya `{ "status": "APPROVED" }` bhejo.
- **Expected:** `200 OK` (`Status updated`). Suspend hote hi customer ka token turant `403` dene lagega.

---

## 04 - Customer Profile (Requires `{{customerToken}}`)

### 14. Get Profile
`GET /api/v1/customer/profile`
- **Kis liye:** Logged-in customer ki apni profile (`name`, `email`, `createdAt`) fetch karne ke liye.
- **Kaise test karein:** Customer Login ke baad seedha Send dabao.
- **Expected:** `200 OK`.

### 15. Update Profile
`PATCH /api/v1/customer/profile`
- **Kis liye:** Customer apna `name` ya `email` update karne ke liye.
- **Kaise test karein:** Sirf `name` update ke liye `{ "name": "..." }` bhejo. `email` badal rahe ho to `currentPassword` bhi bhejna zaroori hai.
- **Expected:** `200 OK`. Email change par purane sessions revoke ho jaate hain (dobara login lagega).

### 16. Change Password
`PATCH /api/v1/customer/profile/password`
- **Kis liye:** Customer ka password badalne ke liye.
- **Kaise test karein:** Body mein `currentPassword` aur `newPassword` (min 8 chars) bhejo.
- **Expected:** `200 OK`. Saare sessions logout ho jaate hain — naye password se Customer Login karo.

---

## 05 - Customer Integrations / BYOK Keys (Requires `{{customerToken}}`)

### 17. List Integrations
`GET /api/v1/customer/integrations`
- **Kis liye:** `CLOUDINARY`, `META`, aur `LINKEDIN` ke configure status aur **masked** metadata dekhne ke liye.
- **Kaise test karein:** Seedha Send dabao.
- **Expected:** `200 OK`. Raw secrets kabhi response mein nahi aayenge.

### 18. Save & Verify Cloudinary Keys
`PUT /api/v1/customer/integrations/cloudinary`
- **Kis liye:** Customer ke Cloudinary account ki keys verify karke encrypted save karne ke liye.
- **Kaise test karein:** Body mein asli `cloudName`, `apiKey`, `apiSecret` (optional `folderPrefix`) daal kar Send dabao.
- **Expected:** Valid keys par `200 OK` (`status: ACTIVE`). Galat keys par `400` aayega (purani valid key overwrite nahi hogi).

### 19. Save & Verify Meta App Keys
`PUT /api/v1/customer/integrations/meta`
- **Kis liye:** Customer ke Meta Developer App ke `appId` aur `appSecret` verify karke encrypted save karne ke liye.
- **Kaise test karein:** Body mein valid `appId` aur `appSecret` daal kar Send dabao.
- **Expected:** Valid credentials par `200 OK` (`status: ACTIVE`), galat par `400`.

### 20. Save LinkedIn App Keys
`PUT /api/v1/customer/integrations/linkedin`
- **Kis liye:** Customer ke LinkedIn Developer App ke `clientId` aur `clientSecret` encrypted save karne ke liye.
- **Kaise test karein:** Body mein `clientId` aur `clientSecret` daal kar Send dabao.
- **Expected:** `200 OK` (`status: PENDING`). Full verification LinkedIn OAuth connect ke waqt `ACTIVE` hoti hai.

### 21. Re-verify Integration
`POST /api/v1/customer/integrations/:provider/verify`
- **Kis liye:** Already saved keys ko dubara ping/verify karne ke liye (e.g., rotate/check karne ke baad).
- **Kaise test karein:** URL mein `CLOUDINARY`, `META`, ya `LINKEDIN` daal kar Send dabao.
- **Expected:** `200 OK` agar valid hai; `400` par DB status `INVALID` mark ho jata hai.

### 22. Delete Integration
`DELETE /api/v1/customer/integrations/:provider`
- **Kis liye:** Saved provider keys DB se hatane ke liye.
- **Kaise test karein:** URL mein provider name (`CLOUDINARY` / `META` / `LINKEDIN`) daal kar Send dabao.
- **Expected:** `200 OK` (`integration removed`).

---

## 06 - Social Accounts / OAuth (Requires `{{customerToken}}`)

### 23. Get OAuth Redirect URIs
`GET /api/v1/customer/social-accounts/redirect-uris`
- **Kis liye:** Fixed Meta & LinkedIn callback URLs paane ke liye jo customer apne Developer App settings mein paste karega.
- **Kaise test karein:** Seedha Send dabao.
- **Expected:** `200 OK` with `meta` aur `linkedin` callback URLs.

### 24. List Connected Social Accounts
`GET /api/v1/customer/social-accounts`
- **Kis liye:** Connected Facebook Pages, Instagram Business Accounts, aur LinkedIn Profiles ki list dekhne ke liye.
- **Kaise test karein:** Seedha Send dabao (OAuth connect karne ke baad yahan accounts dikhenge).
- **Expected:** `200 OK`. Pehle account ki ID `{{socialAccountId}}` mein auto-save hoti hai.

### 25. Connect Meta (Facebook + Instagram)
`POST /api/v1/customer/social-accounts/meta/connect`
- **Kis liye:** Customer ke saved Meta App keys se OAuth `authorizeUrl` generate karne ke liye.
- **Kaise test karein:** Pehle Meta keys save karo, phir Send dabao. Response se `data.authorizeUrl` copy karke **browser mein open** karo aur login/approve karo.
- **Expected:** Approve ke baad callback automatically Pages & linked IG Business accounts save karke frontend redirect karta hai.

### 26. Connect LinkedIn
`POST /api/v1/customer/social-accounts/linkedin/connect`
- **Kis liye:** Customer ke saved LinkedIn App keys se OAuth `authorizeUrl` generate karne ke liye.
- **Kaise test karein:** Pehle LinkedIn keys save karo, phir Send dabao. `data.authorizeUrl` ko **browser mein open** karke allow karo.
- **Expected:** Callback LinkedIn profile save kar deta hai aur `LINKEDIN` integration `ACTIVE` ho jati hai.

### 27. Disconnect Social Account
`DELETE /api/v1/customer/social-accounts/:id`
- **Kis liye:** Connected social account ko deactivate/disconnect karne ke liye.
- **Kaise test karein:** `{{socialAccountId}}` set hone ke baad Send dabao.
- **Expected:** `200 OK` (`Social account disconnected`). Is account par scheduled jobs fail nahi hongi — worker `ACCOUNT_DISCONNECTED` mark karega.

---

## 07 - Media / Cloudinary (Requires `{{customerToken}}`)

### 28. Get Cloudinary Signed Upload Payload
`POST /api/v1/customer/media/upload-signature`
- **Kis liye:** Frontend se **direct Cloudinary upload** karne ke liye short-lived SHA-1 signature lene ke liye (`apiSecret` expose kiye bina).
- **Kaise test karein:** Body mein `{ "resourceType": "image" }` ya `"video"` bhejo.
- **Expected:** `200 OK` with `uploadUrl`, `apiKey`, `timestamp`, `folder`, `signature`.

### 29. Register Uploaded Media
`POST /api/v1/customer/media`
- **Kis liye:** Cloudinary upload complete hone ke baad us file ka metadata (`providerAssetId`, `url`, `mimeType`) DB mein save karne ke liye.
- **Kaise test karein:** Body mein apni Cloudinary `res.cloudinary.com/<cloudName>/...` URL aur fields daal kar Send dabao.
- **Expected:** `201 Created`. Test script `{{mediaId}}` auto-save kar deti hai. Galat `cloudName` wali URL reject (`400`) hoti hai.

### 30. List Media Library
`GET /api/v1/customer/media`
- **Kis liye:** Customer ki saari uploaded photos/videos ki list dekhne ke liye.
- **Kaise test karein:** Seedha Send dabao.
- **Expected:** `200 OK` with media array.

### 31. Delete Media
`DELETE /api/v1/customer/media/:id`
- **Kis liye:** Media ko Cloudinary (best-effort) aur DB se delete karne ke liye.
- **Kaise test karein:** `{{mediaId}}` set hone par Send dabao. Agar kisi post mein attached hai to `409` aayega.
- **Expected:** `200 OK` (`Media deleted`).

---

## 08 - Posts & Scheduling (Requires `{{customerToken}}`)

### 32. Create Scheduled Post
`POST /api/v1/customer/posts`
- **Kis liye:** Ek ya multiple social accounts (FB/IG/LinkedIn) par future date/time ke liye post schedule karne ke liye (DB + BullMQ queue).
- **Kaise test karein:** `{{scheduledAt}}` ko future ISO UTC time par set karo, valid `{{socialAccountId}}` aur (Instagram ke liye mandatory) `{{mediaId}}` bhejo.
- **Expected:** `201 Created`. `{{postId}}` aur `{{targetId}}` auto-save ho jaate hain. Time aane par worker automatically publish karega.

### 33. Create Draft Post
`POST /api/v1/customer/posts`
- **Kis liye:** Post ko bina queue mein daale `DRAFT` status mein save karne ke liye.
- **Kaise test karein:** Body mein `"mode": "DRAFT"` bhejo (`scheduledAt` required nahi).
- **Expected:** `201 Created` (`status: DRAFT`).

### 34. List Posts
`GET /api/v1/customer/posts`
- **Kis liye:** Customer ki saari posts, unke media, aur platform-wise status (`SCHEDULED`, `PUBLISHED`, `FAILED`, etc.) dekhne ke liye.
- **Kaise test karein:** Seedha Send dabao.
- **Expected:** `200 OK`.

### 35. Get Post By ID
`GET /api/v1/customer/posts/:id`
- **Kis liye:** Kisi ek post ki full detail aur har target ke **`PublishingLog` attempts** dekhne ke liye.
- **Kaise test karein:** `{{postId}}` set hone par Send dabao.
- **Expected:** `200 OK` with `targets[].logs`.

### 36. Reschedule Target
`PATCH /api/v1/customer/posts/:id/targets/:targetId/reschedule`
- **Kis liye:** Kisi ek platform target ka schedule time badalne (ya `FAILED`/`DRAFT`/`CANCELLED` target ko dubara schedule karne) ke liye.
- **Kaise test karein:** Body mein naya future ISO UTC `scheduledAt` bhejo aur Send dabao.
- **Expected:** `200 OK`. Purani Redis job hatakar nayi job enqueue ho jaati hai.

### 37. Cancel Target
`POST /api/v1/customer/posts/:id/targets/:targetId/cancel`
- **Kis liye:** Scheduled target ko cancel karne aur BullMQ queue se job hatane ke liye.
- **Kaise test karein:** `{{postId}}` aur `{{targetId}}` set hone par Send dabao.
- **Expected:** `200 OK` (`status: CANCELLED`).

### 38. Delete Post
`DELETE /api/v1/customer/posts/:id`
- **Kis liye:** Post aur uske queued jobs delete karne ke liye.
- **Kaise test karein:** `{{postId}}` set hone par Send dabao. Agar koi target `PROCESSING` ya `PUBLISHED` hai to `409` aayega.
- **Expected:** `200 OK` (`Post deleted`).
