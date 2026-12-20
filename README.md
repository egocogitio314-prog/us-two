# Us two

A small website for the two of us: important dates with countdowns, a wishlist, plans with a "Tonight?" picker, a memories photo album and love notes. It is hosted on GitHub Pages. Firebase handles sign-in (Google accounts) and stores the data and photos in Firestore.

## Files

- `index.html`: the whole app
- `config.js`: the Firebase web app config
- `firestore.rules`: security rules that let only our two Google accounts in

## Setup (one time, free Spark plan, no card needed)

1. **Project.** At console.firebase.google.com, add a project. Google Analytics isn't needed.
2. **Web app.** Go to Project settings → General → Your apps → Web (</>) and register an app. Copy the `firebaseConfig` values into `config.js`.
3. **Sign-in.** Go to Build → Authentication → Get started → Sign-in method → Google → Enable.
   Then go to Authentication → Settings → Authorized domains and add `<your-github-name>.github.io`.
4. **Database.** Go to Build → Firestore Database → Create database. Choose the `eur3` (Europe) location and production mode.
5. **Rules.** Open the Firestore → Rules tab, paste in `firestore.rules` with your two Gmail addresses, and press Publish.
6. **GitHub Pages.** In the repository, go to Settings → Pages → Deploy from a branch → `main` / root.

## Photos

Photos are shrunk in the browser and saved in Firestore, about 200–600 KB each. That keeps everything on the free plan. The free tier holds 1 GiB, which is roughly 2,000–4,000 photos.

## On the phone

Open the site, sign in with Google, then choose "Add to Home Screen" in the browser menu.
