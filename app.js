// Planwithmtamta starter application logic (LocalStorage fallback + Firebase ready)
// ჩაანაცვლეთ firebaseConfig თქვენი Firebase პროექტის მონაცემებით საჭიროებისამებრ.

const STORAGE_TRIPS_KEY = "planwithmtamta_trips_v1";
const STORAGE_TODOS_KEY = "planwithmtamta_todos_v1";

const defaultTrips = [
  {
    id: crypto.randomUUID(),
    title: "სამაგალითო მარშრუტი",
    dates: "2027",
    notes: "დაამატეთ თქვენი რეალური მოგზაურობის გეგმა ღილაკით '+ ახალი გეგმა'."
  }
];

const defaultTodos = [
  { id: crypto.randomUUID(), text: "პასპორტი და ბილეთები", done: false },
  { id: crypto.randomUUID(), text: "სამოგზაურო დაზღვევა", done: false }
];

function loadJSON(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch {
    return fallback;
  }
}

function saveJSON(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
}

let trips = loadJSON(STORAGE_TRIPS_KEY, defaultTrips);
let todos = loadJSON(STORAGE_TODOS_KEY, defaultTodos);

const tripListEl = document.getElementById("trip-list");
const todoListEl = document.getElementById("todo-list");
const todoFormEl = document.getElementById("todo-form");
const todoInputEl = document.getElementById("todo-input");
const modalEl = document.getElementById("trip-modal");
const tripFormEl = document.getElementById("trip-form");
const addTripBtn = document.getElementById("add-trip-btn");
const closeModalBtn = document.getElementById("close-modal-btn");

function renderTrips() {
  tripListEl.innerHTML = "";
  trips.forEach((trip) => {
    const card = document.createElement("article");
    card.className = "trip-card";
    card.innerHTML = `
      <h3>${escapeHTML(trip.title)}</h3>
      <div class="trip-dates">${escapeHTML(trip.dates)}</div>
      <p class="trip-notes">${escapeHTML(trip.notes || "")}</p>
    `;
    tripListEl.appendChild(card);
  });
}

function renderTodos() {
  todoListEl.innerHTML = "";
  todos.forEach((item) => {
    const li = document.createElement("li");
    if (item.done) li.classList.add("done");

    const checkbox = document.createElement("input");
    checkbox.type = "checkbox";
    checkbox.checked = item.done;
    checkbox.addEventListener("change", () => {
      item.done = checkbox.checked;
      saveJSON(STORAGE_TODOS_KEY, todos);
      renderTodos();
    });

    const span = document.createElement("span");
    span.textContent = item.text;

    li.append(checkbox, span);
    todoListEl.appendChild(li);
  });
}

function escapeHTML(str) {
  return String(str)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

addTripBtn.addEventListener("click", () => {
  tripFormEl.reset();
  modalEl.showModal();
});

closeModalBtn.addEventListener("click", () => {
  modalEl.close();
});

tripFormEl.addEventListener("submit", (e) => {
  e.preventDefault();
  const data = new FormData(tripFormEl);
  const title = (data.get("title") || "").toString().trim();
  const dates = (data.get("dates") || "").toString().trim();
  const notes = (data.get("notes") || "").toString().trim();
  if (!title || !dates) return;

  trips.unshift({
    id: crypto.randomUUID(),
    title,
    dates,
    notes
  });
  saveJSON(STORAGE_TRIPS_KEY, trips);
  renderTrips();
  modalEl.close();
});

todoFormEl.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = todoInputEl.value.trim();
  if (!text) return;

  todos.push({
    id: crypto.randomUUID(),
    text,
    done: false
  });
  saveJSON(STORAGE_TODOS_KEY, todos);
  todoInputEl.value = "";
  renderTodos();
});

renderTrips();
renderTodos();
