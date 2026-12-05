# Planwithmtamta — MVP-ის ტექნიკური განახლება (Vercel)

## დანერგვა
1. ეს პროექტი ატვირთე GitHub-ის რეპოზიტორიაში, რომელიც Vercel-ს უკავშირდება, ან ჩაანაცვლე არსებული პროექტის ფაილები ამ არქივის შიგთავსით.
2. Vercel-ში გახსენი **Project → Settings → Environment Variables** და დაამატე `GEMINI_API_KEY`.
3. სურვილისამებრ შეგიძლია დაამატო `GEMINI_MODEL`. თუ არ დაამატებ, სერვერი სცდის `gemini-3.8-flash`-ს, შემდეგ კი `gemini-3.5-flash-lite`-ს.
4. Environment Variable-ის დამატების ან შეცვლის შემდეგ გააკეთე ახალი Deploy.
5. Firebase Console → Firestore → Rules-ში გამოაქვეყნე ამ პროექტში არსებული `firestore.rules`. **არ დატოვო Firestore Test mode-ში.**
6. Firebase Authentication-ში ჩართე აპში გამოყენებული შესვლის მეთოდები (Email/Password და Google).

## უსაფრთხოება
- Gemini-ის საიდუმლო გასაღები გამოიყენება მხოლოდ სერვერზე `/api/gemini` ფუნქციაში. ბრაუზერი მას აღარ იღებს და `localStorage`-ში აღარ ინახავს.
- Firestore-ის წესები მომხმარებელს მხოლოდ საკუთარი `users/{uid}` მონაცემების წაკითხვისა და შეცვლის უფლებას აძლევს.
- API-ს აქვს მარტივი, მეხსიერებაზე დაფუძნებული მოთხოვნების ლიმიტი. ეს MVP-ის დროებითი დაცვაა და Vercel-ის ყველა სერვერულ ინსტანციას შორის საერთო არ არის. დიდი საჯარო გაშვებისთვის დაამატე საერთო rate-limit სერვისი (მაგალითად Upstash Redis).
- Firebase-ის ვებ-კონფიგურაცია ბრაუზერში ჩანს და ეს ნორმალურია; მონაცემებს იცავს Authentication და Firestore Security Rules. Firebase API key-ს Console-ში შესაბამისი API/domain შეზღუდვებიც დაუყენე.

## ფაილები
- `index.html` — აპლიკაციის frontend
- `api/gemini.js` — Vercel-ის AI proxy
- `firestore.rules` — Firestore-ის წვდომის წესები
- `sw.js`, `manifest.json`, `icon-192.png`, `icon-512.png` — PWA ფაილები

## შემოწმება
Inline JavaScript და Vercel-ის API ფუნქცია შემოწმებულია Node.js syntax check-ით. API ფუნქციაზე გავლილია smoke test-ები (წარმატებული პასუხი, არასწორი HTTP მეთოდი და rate limit). Firebase Authentication-ისა და Gemini-ის რეალური end-to-end ტესტი უნდა ჩატარდეს შენს Vercel/Firebase გარემოში.
