# Planwithmtamta — Deployment Package

## დანერგვა Firebase Hosting-ზე
1. გახსენით ტერმინალი და გადადით ამოარქივებულ საქაღალდეში.
2. დარწმუნდით, რომ გაქვთ Firebase CLI (`npm install -g firebase-tools`).
3. გაიარეთ ავტორიზაცია: `firebase login`
4. საჭიროების შემთხვევაში განაახლეთ პროექტის ID ფაილში `.firebaserc`.
5. გაუშვით დანერგვა: `firebase deploy --only hosting`
