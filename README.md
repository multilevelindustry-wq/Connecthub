# ConnectHub — Firebase community website

A responsive community directory for opted-in WhatsApp contacts, WhatsApp group invitations and social profile/content links.

## Included
- Account creation with name and WhatsApp number saved directly to Firestore; no SMS verification. A Firestore phone registry prevents the same normalized number from being claimed by a second UID.
- Member profile with name, country, bio and opt-in public directory visibility.
- Search/filter for opted-in members; CSV export of public directory entries.
- WhatsApp group publishing, category filtering and invitation links.
- YouTube, TikTok, Instagram, Facebook and Telegram link publishing/filtering.
- Saved group/social cards for the current browser session.
- Responsive desktop/mobile layout and privacy guidance.
- Firestore security rules that restrict profile reads to the owner or signed-in users when the profile is discoverable; users can only edit their own profile and posts. The `phoneRegistry` collection reserves one account per WhatsApp number.

## Setup
1. Create a Firebase project at https://console.firebase.google.com.
2. Add a **Web app** and copy its config into `firebase-config.js`.
3. In **Authentication → Sign-in method**, enable **Anonymous** sign-in. Phone/SMS sign-in is not used.
4. In **Authentication → Settings → Authorized domains**, add the domain where this site will be hosted. For local testing, use a local static server and add its hostname if needed.
5. Create a **Cloud Firestore** database.
6. Open Firestore **Rules**, replace the rules with the contents of `firestore.rules`, and publish.
7. Serve the folder from a static web server (Firebase Hosting recommended). ES module imports will not work by opening `index.html` as a `file://` URL.

### Deploy with Firebase Hosting
Install Firebase CLI, then run:
```bash
npm install -g firebase-tools
firebase login
firebase init hosting
# choose the existing Firebase project; set public directory to this folder
firebase deploy
```
If you use a different folder name, set the Hosting public directory accordingly.

## Important Firebase notes
- Firebase Anonymous Authentication creates a platform UID without sending an SMS. The WhatsApp number is user-entered profile data and is not verified; other users should not assume it is authentic. The phone registry blocks duplicate claims, but anonymous accounts have no recoverable login credential. If a person uses a different device/browser and the number is already owned by another anonymous UID, the site can block duplicate registration but cannot securely sign them into that existing UID. Cross-device account recovery requires adding a sign-in method such as email/password or phone authentication.
- SMS verification may require billing/quotas or reCAPTCHA depending on Firebase settings and region. Configure test phone numbers in Firebase Auth for development.
- This starter uses Firebase's client SDK. Never put service-account private keys in the website.
- Group and social links are public content for signed-in users. Before launching publicly, add moderation/admin workflows, rate limiting (for example via App Check and trusted backend functions), link scanning, and a published privacy policy/terms.
- Contact CSV export includes only profiles whose owners enabled public directory visibility. Explain this clearly to members and provide a way to opt out.
- Firestore rules prevent non-owners from editing/deleting posts. A production moderation role should be implemented using trusted custom claims or a server-side admin service, not a client-side role field.

## Current scope
This is a functional starter foundation, not a production moderation platform. It does not include a full admin dashboard, email notifications, image uploads, analytics, paid promotion, or automated follower/subscriber exchanges. Social links are discovery links; no platform engagement is guaranteed.


## Latest update: email/password, daily downloads and social thumbnails

1. In Firebase Console, open **Authentication → Sign-in method** and enable **Email/Password**. Existing anonymous accounts are prompted to add an email and password to their current account the next time they open the updated site.
2. Publish the included `firestore.rules` in **Firestore Database → Rules**. These rules allow signed-in members to read the public member directory and daily export archive.
3. New accounts require name, WhatsApp number in international format, email and a password of at least 6 characters. A phone number is reserved in `phoneRegistry`; a duplicate number is rejected and the user is switched to the sign-in form.
4. Registered phone numbers are included in daily CSV exports. The first signed-in visit each day creates that date's archive; later registrations that day are added to that day's file. Older date archives remain available from the WhatsApp contacts page.
5. When publishing a social link, add a public image URL in **Image URL (optional)** to display its thumbnail. The image must be publicly accessible over HTTPS.

**Important:** This version intentionally makes registered phone numbers visible to signed-in members and downloadable in CSV files, as requested. Obtain clear consent from users before registration. Do not use this public-directory approach for private or sensitive contact lists.

**Daily export architecture note:** Daily snapshots are created by the first signed-in visitor on each calendar day, not by a scheduled server job. The previous day's archive is retained in Firestore. For very large directories, use a trusted Firebase Cloud Function/ scheduled backend to generate and store exports instead of client-side snapshot creation.
