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
3. In **Authentication → Sign-in method**, enable **Email/Password** sign-in. Phone/SMS sign-in is not used.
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
- Firebase Email/Password Authentication creates the account without sending an SMS. The WhatsApp number is user-entered profile data and is not verified; other users should not assume it is authentic. Each number is reserved to one account and sign-in uses that number plus the password.
- Password sign-in requires Email/Password to be enabled in Firebase Authentication. No SMS verification is used.
- This starter uses Firebase's client SDK. Never put service-account private keys in the website.
- Group and social links are public content for signed-in users. Before launching publicly, add moderation/admin workflows, rate limiting (for example via App Check and trusted backend functions), link scanning, and a published privacy policy/terms.
- Contact CSV export includes every registered profile. The WhatsApp numbers are unverified user-submitted data; clearly disclose this public directory behavior and obtain users’ consent before publishing the site.
- Firestore rules prevent non-owners from editing/deleting posts. A production moderation role should be implemented using trusted custom claims or a server-side admin service, not a client-side role field.

## Current scope
This is a functional starter foundation, not a production moderation platform. It does not include a full admin dashboard, email notifications, image uploads, analytics, paid promotion, or automated follower/subscriber exchanges. Social links are discovery links; no platform engagement is guaranteed.


## Password sign-in and phone directory
- In Firebase Console → Authentication → Sign-in method, enable **Email/Password**. Phone/SMS sign-in is not required.
- New users register with name, international WhatsApp number, and a password of at least 6 characters. They sign in using the same WhatsApp number and password.
- Each phone number is reserved in `phoneRegistry`; duplicate registrations are rejected.
- Newly registered profiles are automatically marked discoverable and included in the downloadable contacts directory. The directory displays personal phone numbers, so publish this site only with clear notice and appropriate consent.
- Existing anonymous accounts remain usable on the device where they are signed in. Open My profile and use **Add password to this account** before signing out to link the existing account to its WhatsApp-number/password sign-in.
- Social cards automatically use YouTube thumbnails when a video URL is supplied. For TikTok, Instagram, Facebook, and Telegram, provide a public image URL in the optional Preview image URL field to show the creator/content image; otherwise the platform icon is shown.
