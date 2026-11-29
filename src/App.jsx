import { useEffect, useMemo, useState } from "react";
import Auth from "./Auth";
import { supabase } from "./lib/supabase";

const translations = {
  EN: {
    tagline: "Buy and sell across Georgia", search: "Search products, cars, apartments...",
    location: "All Georgia", sell: "Post an ad", categories: "Browse categories",
    featured: "Fresh finds across Georgia", all: "All", view: "View details",
    noResults: "No listings found. Try another search.", postTitle: "Post your ad",
    title: "Ad title", price: "Price (₾)", city: "City", category: "Category",
    description: "Description", submit: "Publish ad", cancel: "Cancel",
    choose: "Choose a category", success: "Your ad has been added!",
    condition: "Condition", used: "Used", new: "New", footer: "A simpler way to buy and sell in Georgia."
  },
  KA: {
    tagline: "იყიდე და გაყიდე საქართველოს მასშტაბით", search: "მოძებნე პროდუქტი, მანქანა, ბინა...",
    location: "მთელი საქართველო", sell: "განათავსე განცხადება", categories: "კატეგორიები",
    featured: "ახალი განცხადებები საქართველოში", all: "ყველა", view: "დეტალების ნახვა",
    noResults: "განცხადებები ვერ მოიძებნა.", postTitle: "განათავსე განცხადება",
    title: "განცხადების სათაური", price: "ფასი (₾)", city: "ქალაქი", category: "კატეგორია",
    description: "აღწერა", submit: "გამოქვეყნება", cancel: "გაუქმება",
    choose: "აირჩიე კატეგორია", success: "განცხადება დაემატა!",
    condition: "მდგომარეობა", used: "მეორადი", new: "ახალი", footer: "იყიდე და გაყიდე მარტივად საქართველოში."
  },
  RU: {
    tagline: "Покупайте и продавайте по всей Грузии", search: "Поиск товаров, авто, квартир...",
    location: "Вся Грузия", sell: "Разместить объявление", categories: "Категории",
    featured: "Новые объявления по всей Грузии", all: "Все", view: "Подробнее",
    noResults: "Объявления не найдены.", postTitle: "Новое объявление",
    title: "Название объявления", price: "Цена (₾)", city: "Город", category: "Категория",
    description: "Описание", submit: "Опубликовать", cancel: "Отмена",
    choose: "Выберите категорию", success: "Объявление добавлено!",
    condition: "Состояние", used: "Б/у", new: "Новое", footer: "Покупать и продавать в Грузии стало проще."
  }
};

const categoryList = [
  { name: "Vehicles", icon: "🚗" },
  { name: "Real Estate", icon: "🏠" },
  { name: "Electronics", icon: "📱" },
  { name: "Home & Garden", icon: "🛋️" },
  { name: "Fashion", icon: "👕" },
  { name: "Sports", icon: "⚽" },
  { name: "Jobs", icon: "💼" },
  { name: "Services", icon: "🛠️" }
];

const initialListings = [
  { id: 1, title: "iPhone 15 Pro 256GB", price: 1850, city: "Batumi", category: "Electronics", emoji: "📱", condition: "Used", description: "Excellent condition, works perfectly." },
  { id: 2, title: "Modern apartment for rent", price: 900, suffix: "/ month", city: "Batumi", category: "Real Estate", emoji: "🏠", condition: "Used", description: "Bright apartment close to the sea." },
  { id: 3, title: "Mountain bike", price: 450, city: "Tbilisi", category: "Sports", emoji: "🚲", condition: "Used", description: "Ready for a new owner." },
  { id: 4, title: "Comfortable office chair", price: 180, city: "Kutaisi", category: "Home & Garden", emoji: "🪑", condition: "Used", description: "Comfortable chair in good condition." },
  { id: 5, title: "Toyota Prius 2015", price: 13500, city: "Batumi", category: "Vehicles", emoji: "🚗", condition: "Used", description: "Reliable and economical car." },
  { id: 6, title: "Gaming laptop", price: 2200, city: "Tbilisi", category: "Electronics", emoji: "💻", condition: "Used", description: "Great for gaming and study." }
];

const cities = ["Batumi", "Tbilisi", "Kutaisi", "Rustavi", "Zugdidi", "Gori", "Poti", "Telavi", "Other"];

export default function App() {
  const [listings, setListings] = useState(initialListings);
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [language, setLanguage] = useState("EN");
  const [showForm, setShowForm] = useState(false);
  const [selectedListing, setSelectedListing] = useState(null);
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ title: "", price: "", city: "Batumi", category: "Electronics", description: "", condition: "Used" });
  const [user, setUser] = useState(null);
  const [showAuth, setShowAuth] = useState(false);
  useEffect(() => {
    let mounted = true;

    supabase.auth.getSession().then(({ data: { session } }) => {
      if (mounted) setUser(session?.user ?? null);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null);
    });

    return () => {
      mounted = false;
      subscription.unsubscribe();
    };
  }, []);

  useEffect(() => {
    async function loadListings() {
      const { data, error } = await supabase
        .from("listings")
        .select("*")
        .eq("status", "active")
        .order("created_at", { ascending: false });

      if (error) {
        console.error("Could not load GoMarket listings:", error.message);
        return;
      }

      const savedListings = (data || []).map((item) => ({
        ...item,
        emoji: categoryList.find((category) => category.name === item.category)?.icon || "📦"
      }));
      setListings([...savedListings, ...initialListings]);
    }

    loadListings();
  }, []);

  const t = translations[language];

  const filteredListings = useMemo(() => listings.filter((item) => {
    const text = `${item.title} ${item.city} ${item.category} ${item.description}`.toLowerCase();
    return text.includes(search.toLowerCase()) && (selectedCategory === "All" || item.category === selectedCategory);
  }), [listings, search, selectedCategory]);

  function updateForm(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  async function publishListing(event) {
    event.preventDefault();

    if (!user) {
      setShowForm(false);
      setShowAuth(true);
      return;
    }

    const { data, error } = await supabase
      .from("listings")
      .insert({
        user_id: user.id,
        title: form.title.trim(),
        price: Number(form.price),
        city: form.city,
        category: form.category,
        condition: form.condition,
        description: form.description.trim()
      })
      .select()
      .single();

    if (error) {
      setNotice(error.message);
      window.setTimeout(() => setNotice(""), 5000);
      return;
    }

    const newListing = {
      ...data,
      emoji: categoryList.find((item) => item.name === data.category)?.icon || "📦"
    };
    setListings((current) => [newListing, ...current]);
    setShowForm(false);
    setSelectedCategory("All");
    setSearch("");
    setForm({ title: "", price: "", city: "Batumi", category: "Electronics", description: "", condition: "Used" });
    setNotice(t.success);
    window.setTimeout(() => setNotice(""), 3500);
  }

  function openPostForm() {
    if (!user) {
      setShowAuth(true);
      return;
    }
    setShowForm(true);
  }

  return (
    <div className="app-shell">
      <header className="topbar">
        <a className="brand" href="#" aria-label="GoMarket home"><span className="brand-mark">G</span><span>Go<span className="brand-accent">Market</span></span></a>
        <p className="tagline">{t.tagline}</p>
        <div className="top-actions">
          <label className="language-label" htmlFor="language">Language</label>
          <select id="language" className="language-select" value={language} onChange={(event) => setLanguage(event.target.value)}>
            <option value="EN">EN</option><option value="KA">ქართული</option><option value="RU">RU</option>
          </select>
          {user ? (
            <button className="secondary-button" onClick={async () => { await supabase.auth.signOut(); }}>
              Log out
            </button>
          ) : (
            <button className="secondary-button" onClick={() => setShowAuth(true)}>
              Log in / Sign up
            </button>
          )}
          <button className="primary-button header-post" onClick={openPostForm}>＋ {t.sell}</button>
        </div>
      </header>

      <main>
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow">GOMARKET · GEORGIA</span>
            <h1>{t.tagline}<span className="hero-dot">.</span></h1>
            <p>Discover great deals from people and businesses near you.</p>
            <div className="search-panel">
              <span className="search-icon">⌕</span>
              <input aria-label="Search listings" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t.search} />
              <span className="search-location">📍 {t.location}</span>
            </div>
          </div>
          <div className="hero-art" aria-hidden="true"><div className="art-circle circle-one"></div><div className="art-circle circle-two"></div><div className="art-card card-back">🛍️</div><div className="art-card card-front">✨</div><span className="art-spark">✳</span></div>
        </section>

        <section className="category-section">
          <div className="section-heading"><div><span className="eyebrow">EXPLORE</span><h2>{t.categories}</h2></div></div>
          <div className="category-grid">
            <button className={selectedCategory === "All" ? "category-tile active" : "category-tile"} onClick={() => setSelectedCategory("All")}><span>🌐</span><b>{t.all}</b></button>
            {categoryList.map((category) => <button key={category.name} className={selectedCategory === category.name ? "category-tile active" : "category-tile"} onClick={() => setSelectedCategory(category.name)}><span>{category.icon}</span><b>{category.name}</b></button>)}
          </div>
        </section>

        <section className="listings-section">
          <div className="section-heading listing-heading"><div><span className="eyebrow">JUST LISTED</span><h2>{t.featured}</h2></div><span className="result-count">{filteredListings.length} listings</span></div>
          {filteredListings.length === 0 ? <div className="empty-state"><span>🔎</span><h3>{t.noResults}</h3><button className="text-button" onClick={() => { setSearch(""); setSelectedCategory("All"); }}>{t.all}</button></div> :
            <div className="listing-grid">{filteredListings.map((item) => <article className="listing-card" key={item.id}>
              <button className="listing-image" onClick={() => setSelectedListing(item)} aria-label={`View ${item.title}`}><span className="listing-emoji">{item.emoji}</span><span className="image-tag">{item.condition || "Used"}</span></button>
              <div className="listing-info"><span className="listing-category">{item.category}</span><h3>{item.title}</h3><div className="listing-price">{Number(item.price).toLocaleString()} ₾ {item.suffix && <small>{item.suffix}</small>}</div><div className="listing-bottom"><span>📍 {item.city}</span><button className="details-button" onClick={() => setSelectedListing(item)}>{t.view} ↗</button></div></div>
            </article>)}</div>
          }
        </section>
        <section className="sell-banner"><div><span className="eyebrow">YOUR NEXT CUSTOMER IS HERE</span><h2>Have something to sell?</h2><p>Reach people across Georgia. Posting your first ad is simple.</p></div><button className="light-button" onClick={openPostForm}>＋ {t.sell}</button></section>
      </main>

      <footer className="footer"><a className="brand footer-brand" href="#"><span className="brand-mark">G</span><span>Go<span className="brand-accent">Market</span></span></a><p>{t.footer}</p><span>© {new Date().getFullYear()} GoMarket</span></footer>

      {showAuth && (
        <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowAuth(false); }}>
          <section className="modal" role="dialog" aria-modal="true" aria-label="Account">
            <button className="close-button" onClick={() => setShowAuth(false)} aria-label="Close">×</button>
            <Auth onLogin={() => setShowAuth(false)} />
          </section>
        </div>
      )}

      {notice && <div className="toast" role="status">✓ {notice}</div>}

      {showForm && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowForm(false); }}><section className="modal" role="dialog" aria-modal="true" aria-labelledby="form-title"><div className="modal-heading"><div><span className="eyebrow">SELL ON GOMARKET</span><h2 id="form-title">{t.postTitle}</h2></div><button className="close-button" onClick={() => setShowForm(false)} aria-label="Close">×</button></div><form onSubmit={publishListing}>
        <label>{t.title}<input name="title" value={form.title} onChange={updateForm} required maxLength="80" placeholder="e.g. Samsung Galaxy S24" /></label>
        <div className="form-row"><label>{t.price}<input name="price" type="number" min="0.01" step="0.01" value={form.price} onChange={updateForm} required placeholder="0" /></label><label>{t.city}<select name="city" value={form.city} onChange={updateForm}>{cities.map((city) => <option key={city}>{city}</option>)}</select></label></div>
        <div className="form-row"><label>{t.category}<select name="category" value={form.category} onChange={updateForm}>{categoryList.map((category) => <option key={category.name}>{category.name}</option>)}</select></label><label>{t.condition}<select name="condition" value={form.condition} onChange={updateForm}><option value="Used">{t.used}</option><option value="New">{t.new}</option></select></label></div>
        <label>{t.description}<textarea name="description" value={form.description} onChange={updateForm} rows="3" maxLength="500" placeholder="Tell buyers about your item..." /></label>
        <div className="modal-actions"><button type="button" className="secondary-button" onClick={() => setShowForm(false)}>{t.cancel}</button><button type="submit" className="primary-button">{t.submit} →</button></div>
      </form></section></div>}

      {selectedListing && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setSelectedListing(null); }}><section className="modal detail-modal" role="dialog" aria-modal="true"><button className="close-button detail-close" onClick={() => setSelectedListing(null)} aria-label="Close">×</button><div className="detail-art">{selectedListing.emoji}</div><span className="listing-category">{selectedListing.category}</span><h2>{selectedListing.title}</h2><div className="detail-price">{Number(selectedListing.price).toLocaleString()} ₾ {selectedListing.suffix || ""}</div><p className="detail-location">📍 {selectedListing.city} · {selectedListing.condition || "Used"}</p><p>{selectedListing.description || "Contact the seller for more information."}</p><button className="primary-button full-button" onClick={() => setSelectedListing(null)}>Close</button></section></div>}
    </div>
  );
}
