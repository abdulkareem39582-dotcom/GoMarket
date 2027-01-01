import { useEffect, useMemo, useRef, useState } from "react";
import { Capacitor } from "@capacitor/core";
import { App as CapacitorApp } from "@capacitor/app";
import { SplashScreen } from "@capacitor/splash-screen";
import Auth from "./Auth";
import { supabase } from "./lib/supabase";
import Messages from "./Messages";
import AdminDashboard from "./AdminDashboard";
import SellerPromotions from "./SellerPromotions";
import { LISTING_PROMOTIONS_ENABLED, SERVICE_PAYMENTS_ENABLED } from "./lib/feature-flags.js";
import SellerProfile from "./SellerProfile";
import ReportListing from "./ReportListing";
import SupportCenter from "./SupportCenter";
import { translate as tr } from "./i18n";
import CategoryFilterFields from "./CategoryFilterFields.js";
import { matchesCategoryFilters, validateCategoryDetails, formatJobSalary, getComparableListingPrice, getVehicleDetailFields, getRentalPeriod } from "./lib/category-marketplace.js";
import { formatSellerTenure } from "./lib/seller-reputation-utils.js";
import MyAdRow from "./MyAdRow.js";
import { formatListingPrice, getRemovedListingStoragePaths, getListingStoragePaths, buildListingPayload, cleanupRemovedListingPhotos, cleanupUploadedListingPhotos, getSellerPauseUpdate, isSellerPaused, getActivePublicListings } from "./lib/my-ads-utils.js";
import { matchesPriceFilters } from "./lib/market-filter-utils.js";
import { addSavedSearch, getSavedSearchStorageKey, hasSearchCriteria, mergeSavedSearches, readSavedSearches, removeSavedSearch, restoreSearchSnapshot, writeSavedSearches } from "./lib/saved-searches.js";
import { matchesListingSearch, getListingSearchScore } from "./lib/search-utils.js";
import { parseListingFiltersFromUrl, serializeListingFiltersToSearch } from "./lib/listing-url-state.js";
import { useDialogFocus } from "./lib/use-dialog-focus.js";
import { clearListingDraft, readListingDraft, writeListingDraft } from "./lib/listing-drafts.js";

const translations = {
  EN: {
    tagline: "Buy and sell across Georgia", heroTitle: "Buy and sell in Georgia, fast and easy", heroDescription: "Find great local deals, discover trusted sellers and give your things a new home.", search: "Search products in Georgia...", searchButton: "Search", listingLoadError: "We could not load listings. Check your connection and try again.", retry: "Try again", browseAll: "Browse all", postFreeAd: "Post free ad", popular: "Popular:", sellerTrust: "Seller reputation", sellerTrustDesc: "Review seller ratings and account history", safeMessaging: "Safe messaging", safeMessagingDesc: "Keep buyer and seller conversations in GoMarket", freePost: "Free to post", freePostDesc: "Share your listing with people across Georgia", heroNoteTitle: "Good finds, close by", heroNoteText: "Discover more around Georgia", heroPin: "Batumi & beyond",
    location: "All Georgia", sell: "Post an ad", categories: "Browse categories",
    featured: "Fresh finds across Georgia", all: "All", view: "View details",
    noResults: "No listings found. Try another search.", postTitle: "Post your ad",
    title: "Ad title", price: "Price", city: "City", category: "Category",
    description: "Description", submit: "Publish ad", cancel: "Cancel",
    choose: "Choose a category", success: "Your ad has been added!",
    condition: "Condition", used: "Used", new: "New", footer: "A simpler way to buy and sell in Georgia."
  },
  KA: {
    tagline: "იყიდე და გაყიდე საქართველოს მასშტაბით", heroTitle: "იყიდე და გაყიდე საქართველოში მარტივად და სწრაფად", heroDescription: "იპოვე კარგი შეთავაზებები ადგილობრივებისგან და აღმოაჩინე სანდო გამყიდველები.", search: "მოძებნე პროდუქტები საქართველოში...", searchButton: "ძებნა", listingLoadError: "განცხადებების ჩატვირთვა ვერ მოხერხდა. შეამოწმეთ კავშირი და სცადეთ ხელახლა.", retry: "ხელახლა ცდა", browseAll: "ყველას ნახვა", postFreeAd: "უფასო განცხადება", popular: "პოპულარული:", sellerTrust: "გამყიდველის რეპუტაცია", sellerTrustDesc: "ნახე გამყიდველის შეფასებები და ანგარიშის ისტორია", safeMessaging: "უსაფრთხო მიმოწერა", safeMessagingDesc: "ესაუბრე მყიდველებსა და გამყიდველებს GoMarket-ში", freePost: "უფასო განთავსება", freePostDesc: "გააზიარე განცხადება მთელ საქართველოში", heroNoteTitle: "კარგი შეთავაზებები ახლოს", heroNoteText: "აღმოაჩინე მეტი საქართველოში", heroPin: "ბათუმი და სხვა ქალაქები",
    location: "მთელი საქართველო", sell: "განათავსე განცხადება", categories: "კატეგორიები",
    featured: "ახალი განცხადებები საქართველოში", all: "ყველა", view: "დეტალების ნახვა",
    noResults: "განცხადებები ვერ მოიძებნა.", postTitle: "განათავსე განცხადება",
    title: "განცხადების სათაური", price: "ფასი (₾)", city: "ქალაქი", category: "კატეგორია",
    description: "აღწერა", submit: "გამოქვეყნება", cancel: "გაუქმება",
    choose: "აირჩიე კატეგორია", success: "განცხადება დაემატა!",
    condition: "მდგომარეობა", used: "მეორადი", new: "ახალი", footer: "იყიდე და გაყიდე მარტივად საქართველოში."
  },
  RU: {
    tagline: "Покупайте и продавайте по всей Грузии", heroTitle: "Покупайте и продавайте в Грузии быстро и просто", heroDescription: "Находите выгодные предложения рядом и знакомьтесь с местными продавцами.", search: "Поиск товаров в Грузии...", searchButton: "Найти", listingLoadError: "Не удалось загрузить объявления. Проверьте подключение и попробуйте ещё раз.", retry: "Повторить", browseAll: "Смотреть все", postFreeAd: "Подать объявление", popular: "Популярное:", sellerTrust: "Репутация продавца", sellerTrustDesc: "Смотрите оценки продавца и историю аккаунта", safeMessaging: "Безопасные сообщения", safeMessagingDesc: "Общайтесь с покупателями и продавцами в GoMarket", freePost: "Бесплатное размещение", freePostDesc: "Разместите объявление для всей Грузии", heroNoteTitle: "Отличные находки рядом", heroNoteText: "Откройте больше по всей Грузии", heroPin: "Батуми и другие города",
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

const categoryTiles = [
  { label: { EN: "Cars", KA: "მანქანები", RU: "Авто" }, category: "Vehicles", icon: "🚗" },
  { label: { EN: "Real Estate", KA: "უძრავი ქონება", RU: "Недвижимость" }, category: "Real Estate", icon: "🏠" },
  { label: { EN: "Electronics", KA: "ელექტრონიკა", RU: "Электроника" }, category: "Electronics", icon: "💻" },
  { label: { EN: "Home & Garden", KA: "სახლი და ბაღი", RU: "Дом и сад" }, category: "Home & Garden", icon: "🛋️" },
  { label: { EN: "Fashion", KA: "მода", RU: "Одежда" }, category: "Fashion", icon: "👕" },
  { label: { EN: "Sports", KA: "სპორტი", RU: "Спорт" }, category: "Sports", icon: "⚽" },
  { label: { EN: "Jobs", KA: "სამუშაო", RU: "Работа" }, category: "Jobs", icon: "💼" },
  { label: { EN: "Services", KA: "სერვისები", RU: "Услуги" }, category: "Services", icon: "🛠️" }
];

const cities = ["Batumi", "Tbilisi", "Kutaisi", "Rustavi", "Zugdidi", "Gori", "Poti", "Telavi", "Other"];

const categorySpecificFields = {
  Vehicles: [
    { name: "vehicleType", label: "Vehicle type", options: ["Car", "SUV", "Motorcycle", "Truck", "Van", "Bus", "Special machinery"] },
    { name: "make", label: "Make / brand", placeholder: "e.g. Toyota", required: true },
    { name: "model", label: "Model", placeholder: "e.g. Prius", required: true },
    { name: "year", label: "Year", type: "number", placeholder: "e.g. 2018", required: true },
    { name: "mileage", label: "Mileage (km)", type: "number", placeholder: "e.g. 85000" },
    { name: "fuelType", label: "Fuel type", options: ["Petrol", "Diesel", "Hybrid", "Electric", "LPG", "CNG"] },
    { name: "transmission", label: "Transmission", options: ["Automatic", "Manual", "CVT", "Semi-automatic"] },
    { name: "driveType", label: "Drive type", options: ["FWD", "RWD", "AWD", "4WD"] },
    { name: "engine", label: "Engine (L)", placeholder: "e.g. 1.8" },
    { name: "customsStatus", label: "Customs status", options: ["Cleared", "Not cleared", "In transit"] },
    { name: "steeringWheel", label: "Steering wheel", options: ["Left", "Right"] }
  ],
  Electronics: [
    { name: "itemType", label: "Product type", options: ["Mobile phone", "Laptop", "Desktop computer", "Tablet", "TV", "Gaming console", "Camera", "Headphones", "Smart watch", "Home appliance", "Other"], required: true },
    { name: "brand", label: "Brand", placeholder: "e.g. Apple, Samsung, Sony" },
    { name: "model", label: "Model", placeholder: "e.g. iPhone 15 Pro" },
    { name: "storage", label: "Storage", options: ["64 GB", "128 GB", "256 GB", "512 GB", "1 TB", "2 TB", "Not applicable"] },
    { name: "color", label: "Color", placeholder: "e.g. Black" },
    { name: "warranty", label: "Warranty", options: ["Valid warranty", "No warranty", "Unknown"] }
  ],
  "Home & Garden": [
    { name: "itemType", label: "Product type", options: ["Furniture", "Kitchenware", "Home decor", "Garden tools", "Appliance", "Lighting", "Other"], required: true },
    { name: "brand", label: "Brand", placeholder: "Brand (optional)" },
    { name: "material", label: "Material", placeholder: "e.g. Wood, metal" },
    { name: "dimensions", label: "Dimensions", placeholder: "e.g. 120 × 60 × 75 cm" },
    { name: "color", label: "Color", placeholder: "e.g. White" }
  ],
  Fashion: [
    { name: "itemType", label: "Product type", options: ["Clothing", "Shoes", "Bags", "Accessories", "Watches", "Jewellery", "Other"], required: true },
    { name: "gender", label: "Collection", options: ["Men", "Women", "Unisex", "Kids"] },
    { name: "size", label: "Size", placeholder: "e.g. M, EU 42" },
    { name: "brand", label: "Brand", placeholder: "Brand (optional)" },
    { name: "color", label: "Color", placeholder: "e.g. Black" }
  ],
  Sports: [
    { name: "itemType", label: "Equipment type", options: ["Fitness equipment", "Bicycle", "Camping", "Outdoor", "Team sports", "Water sports", "Other"], required: true },
    { name: "brand", label: "Brand", placeholder: "Brand (optional)" },
    { name: "size", label: "Size / specification", placeholder: "e.g. L, 27.5 inch" }
  ],
  Services: [
    { name: "itemType", label: "Service category", options: ["Home repair", "Cleaning", "Moving", "Beauty", "Education / tutoring", "IT / web", "Transport", "Events", "Other"], required: true },
    { name: "experience", label: "Experience", options: ["Beginner", "1–3 years", "3–5 years", "5+ years"] },
    { name: "serviceArea", label: "Service area", placeholder: "e.g. Batumi and nearby areas" },
    { name: "availability", label: "Availability", options: ["Weekdays", "Weekends", "Flexible", "By appointment"] }
  ]
};


function formatTimeAgo(dateValue, language = "EN") {
  if (!dateValue) return "";
  const timestamp = new Date(dateValue).getTime();
  if (!Number.isFinite(timestamp)) return "";
  const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
  const units = [
    ["year", 31536000], ["month", 2592000], ["week", 604800],
    ["day", 86400], ["hour", 3600], ["minute", 60]
  ];
  const [unit, size] = units.find(([, secondsPerUnit]) => seconds >= secondsPerUnit) || ["second", 1];
  const value = unit === "second" ? 0 : -Math.floor(seconds / size);
  const locale = language === "KA" ? "ka" : language === "RU" ? "ru" : "en";
  try { return new Intl.RelativeTimeFormat(locale, { numeric: "auto" }).format(value, unit); }
  catch { return language === "RU" ? "недавно" : language === "KA" ? "ახლახან" : "just now"; }
}

function normalizeSearchText(value) {
  return String(value || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function normalizeCityName(value) {
  // Older listings may store a city together with a region/country suffix.
  // Compare the city portion only, while keeping the match exact.
  return normalizeSearchText(String(value || "").split(/[,–—-]/)[0]);
}
const seoCategorySlugs = {
  Vehicles: "vehicles",
  "Real Estate": "real-estate",
  Electronics: "electronics",
  "Home & Garden": "home-garden",
  Fashion: "fashion",
  Sports: "sports",
  Jobs: "jobs",
  Services: "services"
};

function seoSlug(value) {
  return String(value || "listing").normalize("NFKD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80) || "listing";
}

function seoCategoryPath(category) {
  const slug = seoCategorySlugs[category];
  return slug ? "/category/" + slug : "/";
}

function seoListingPath(item) {
  return "/ad/" + encodeURIComponent(String(item.id)) + "/" + seoSlug(item.title);
}

export default function App() {
  const [initialUrlFilters] = useState(() => parseListingFiltersFromUrl(typeof window !== "undefined" ? window.location.search : ""));
  const urlRestorePending = useRef(false);
  const urlInitialized = useRef(false);
  const [listings, setListings] = useState([]);
  const [loadingListings, setLoadingListings] = useState(true);
  const [listingLoadError, setListingLoadError] = useState(false);
  const [loadingMoreListings, setLoadingMoreListings] = useState(false);
  const [hasMoreListings, setHasMoreListings] = useState(false);
  const [totalListingCount, setTotalListingCount] = useState(0);
  const listingRequestId = useRef(0);
  const loadMoreRequestRef = useRef(null);
  const listingNextOffsetRef = useRef(0);
  const LISTING_PAGE_SIZE = 24;
  const [sellerTrust, setSellerTrust] = useState({});
  const [search, setSearch] = useState(initialUrlFilters.search);
  const [debouncedSearch, setDebouncedSearch] = useState(initialUrlFilters.search);
  const [selectedCategory, setSelectedCategory] = useState(initialUrlFilters.selectedCategory);
  const [activeCategoryTile, setActiveCategoryTile] = useState(initialUrlFilters.selectedCategory === "All" ? "All" : categoryTiles.find(item => item.category === initialUrlFilters.selectedCategory)?.label.EN || "");
  const [language, setLanguage] = useState(() => { try { return localStorage.getItem("gomarket-language") || "EN"; } catch { return "EN"; } });
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);
  const [isAppInstalled, setIsAppInstalled] = useState(() => window.matchMedia?.("(display-mode: standalone)").matches || window.navigator.standalone === true);
  const [showForm, setShowForm] = useState(false);
  const [showNotifications, setShowNotifications] = useState(false);
  const [notifications, setNotifications] = useState([]);
  const [isMarkingNotificationsRead, setIsMarkingNotificationsRead] = useState(false);
  const [notificationPermission, setNotificationPermission] = useState(typeof window !== "undefined" && "Notification" in window ? Notification.permission : "unsupported");
  const [showMyAds, setShowMyAds] = useState(false);
  const [myAds, setMyAds] = useState([]);
  const [servicePaymentOrders, setServicePaymentOrders] = useState([]);
  const [servicePaymentsLoading, setServicePaymentsLoading] = useState(false);
  const [servicePaymentsAvailable, setServicePaymentsAvailable] = useState(null);
  const [sellerStats, setSellerStats] = useState({ active: 0, sold: 0, conversations: 0, messages: 0, views: 0 });
  const [sellerFollowers, setSellerFollowers] = useState(0);
  const [featuredListingIds, setFeaturedListingIds] = useState([]);
  const [editingListing, setEditingListing] = useState(null);
  const [savingListing, setSavingListing] = useState(false);
  const listingSubmitInFlight = useRef(false);
  const conversationStartInFlightRef = useRef(new Set());
  const [selectedListing, setSelectedListing] = useState(null);
  const lastSyncedRouteRef = useRef("");
  const routeSyncRequestRef = useRef(0);
  const [selectedPhotoIndex, setSelectedPhotoIndex] = useState(0);
  const [showPhotoViewer, setShowPhotoViewer] = useState(false);
  
  const photoTouchStartX = useRef(null);
  const [notice, setNotice] = useState("");
  const [form, setForm] = useState({ title: "", price: "", currency: "GEL", city: "Batumi", category: "Electronics", description: "", condition: "Used" });
  const [categoryDetails, setCategoryDetails] = useState({});
  const [hasListingDraft, setHasListingDraft] = useState(false);
  const [user, setUser] = useState(null);
  const [showAuth, setShowAuth] = useState(false);
  const [passwordRecovery, setPasswordRecovery] = useState(false);
  const [showMessages, setShowMessages] = useState(false);
  const [showAdmin, setShowAdmin] = useState(false);
  const [showSupport, setShowSupport] = useState(false);
  const [showHelp, setShowHelp] = useState(false);
  const [sellerProfileId, setSellerProfileId] = useState(null);
  const [reportingListing, setReportingListing] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const authUserIdRef = useRef(null);
  const myAdsLoadRequestRef = useRef(0);
  const [unreadMessages, setUnreadMessages] = useState(0);
  const [activeConversationId, setActiveConversationId] = useState(null);
  const [selectedPhotos, setSelectedPhotos] = useState([]);
  const [remainingEditPhotos, setRemainingEditPhotos] = useState([]);
  const [photoPreviews, setPhotoPreviews] = useState([]);
  const [favoriteIds, setFavoriteIds] = useState([]);
  const [favoriteListings, setFavoriteListings] = useState([]);
  const favoriteMutationsRef = useRef(new Set());
  const listingDeleteInFlightRef = useRef(new Set());
  const currentUserIdRef = useRef(user?.id || null);
  currentUserIdRef.current = user?.id || null;
  const [loadingFavoriteListings, setLoadingFavoriteListings] = useState(false);
  const [showFavorites, setShowFavorites] = useState(false);
  const [filterCity, setFilterCity] = useState(initialUrlFilters.filterCity);
  const [filterCondition, setFilterCondition] = useState(initialUrlFilters.filterCondition);
  const [filterCurrency, setFilterCurrency] = useState(initialUrlFilters.filterCurrency);
  const [detailFilters, setDetailFilters] = useState(initialUrlFilters.detailFilters);
  const [minPrice, setMinPrice] = useState(initialUrlFilters.minPrice);
  const [maxPrice, setMaxPrice] = useState(initialUrlFilters.maxPrice);
  const [sortBy, setSortBy] = useState(initialUrlFilters.sortBy);
  const [showAccessibility, setShowAccessibility] = useState(false);
  const [accessibilityText, setAccessibilityText] = useState(() => { try { return localStorage.getItem("gomarket-accessibility-text") || "normal"; } catch { return "normal"; } });
  const [accessibilityContrast, setAccessibilityContrast] = useState(() => { try { return localStorage.getItem("gomarket-accessibility-contrast") === "true"; } catch { return false; } });
  const [accessibilityMotion, setAccessibilityMotion] = useState(() => { try { return localStorage.getItem("gomarket-accessibility-motion") === "true"; } catch { return false; } });
  const [savedSearches, setSavedSearches] = useState([]);
  const [selectedSavedSearchId, setSelectedSavedSearchId] = useState("");

  const authDialogRef = useRef(null);
  const myAdsDialogRef = useRef(null);
  const formDialogRef = useRef(null);
  const listingDialogRef = useRef(null);
  const photoViewerDialogRef = useRef(null);
  const helpDialogRef = useRef(null);
  useDialogFocus(authDialogRef, showAuth && !user);
  useDialogFocus(myAdsDialogRef, showMyAds && !showForm && !showAdmin && !showSupport && !sellerProfileId);
  useDialogFocus(formDialogRef, showForm);
  useDialogFocus(listingDialogRef, Boolean(selectedListing) && !showPhotoViewer && !sellerProfileId && !reportingListing && !showAuth && !showForm && !showMessages && !showAdmin && !showSupport);
  useDialogFocus(photoViewerDialogRef, showPhotoViewer);
  useDialogFocus(helpDialogRef, showHelp);


  useEffect(() => {
    let active = true;
    async function loadAndSyncSavedSearches() {
      const userKey = getSavedSearchStorageKey(user?.id);
      const localSearches = readSavedSearches(window.localStorage, userKey);
      setSelectedSavedSearchId("");
      if (!user?.id) {
        setSavedSearches(localSearches);
        return;
      }

      const guestSearches = readSavedSearches(window.localStorage, getSavedSearchStorageKey(null));
      const { data: accountRows, error } = await supabase.from("saved_searches")
        .select("id,name,filters,created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(10);
      if (!active) return;
      if (error) {
        console.warn("Could not sync account saved searches:", error.message);
        setSavedSearches(mergeSavedSearches(localSearches, guestSearches));
        return;
      }

      const toSavedSearch = row => ({
        id: row.id,
        name: row.name,
        createdAt: row.created_at || "",
        filters: row.filters || {}
      });
      const accountSearches = (accountRows || []).map(toSavedSearch);
      const merged = mergeSavedSearches(accountSearches, localSearches, guestSearches);
      const accountFilterKeys = new Set(accountSearches.map(item => JSON.stringify(item.filters)));
      const pending = merged.filter(item => !accountFilterKeys.has(JSON.stringify(item.filters)));
      if (pending.length) {
        const { error: syncError } = await supabase.from("saved_searches").upsert(
          pending.map(item => ({ user_id: user.id, name: item.name, filters: item.filters, created_at: item.createdAt || new Date().toISOString() })),
          { onConflict: "user_id,filters", ignoreDuplicates: true }
        );
        if (!active) return;
        if (syncError) {
          console.warn("Could not transfer device saved searches to the account:", syncError.message);
          setSavedSearches(merged);
          return;
        }
      }

      const { data: syncedRows, error: reloadError } = await supabase.from("saved_searches")
        .select("id,name,filters,created_at")
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(10);
      if (!active) return;
      const finalSearches = reloadError ? merged : (syncedRows || []).map(toSavedSearch);
      setSavedSearches(finalSearches);
      writeSavedSearches(window.localStorage, userKey, finalSearches);
      const guestSearchesTransferred = guestSearches.every(guest =>
        finalSearches.some(saved => JSON.stringify(saved.filters) === JSON.stringify(guest.filters))
      );
      if (!reloadError && guestSearches.length && guestSearchesTransferred) {
        try { window.localStorage.removeItem(getSavedSearchStorageKey(null)); } catch {}
      }
    }
    loadAndSyncSavedSearches();
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!SERVICE_PAYMENTS_ENABLED) {
      setServicePaymentsLoading(false);
      setServicePaymentsAvailable(false);
      setServicePaymentOrders([]);
      return undefined;
    }
    if (!showMyAds || !user?.id) return undefined;
    let active = true;
    setServicePaymentsLoading(true);
    supabase.from("service_payment_orders")
      .select("id,service_code,status,currency,amount,created_at,paid_at")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20)
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          // The optional paid-services table may not exist until the reviewed migration is approved.
          setServicePaymentsAvailable(false);
          setServicePaymentOrders([]);
        } else {
          setServicePaymentsAvailable(true);
          setServicePaymentOrders(data || []);
        }
      })
      .catch(() => {
        if (active) {
          setServicePaymentsAvailable(false);
          setServicePaymentOrders([]);
        }
      })
      .finally(() => {
        if (active) setServicePaymentsLoading(false);
      });
    return () => { active = false; };
  }, [showMyAds, user?.id]);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;
    SplashScreen.hide({ fadeOutDuration: 250 }).catch((error) => {
      console.warn("GoMarket launch splash could not be hidden:", error);
    });
  }, []);

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return undefined;
    let subscription;
    let disposed = false;
    CapacitorApp.addListener("backButton", () => {
      if (showPhotoViewer) { setShowPhotoViewer(false); return; }
      if (showAccessibility) { setShowAccessibility(false); return; }
      if (showNotifications) { setShowNotifications(false); return; }
      if (reportingListing) { setReportingListing(null); return; }
      if (sellerProfileId) { setSellerProfileId(null); return; }
      if (showMessages) { setShowMessages(false); setActiveConversationId(null); return; }
      if (showAdmin) { setShowAdmin(false); return; }
      if (showSupport) { setShowSupport(false); return; }
      if (showHelp) { setShowHelp(false); return; }
      if (showForm) { setShowForm(false); setEditingListing(null); setSelectedPhotos([]); setRemainingEditPhotos([]); return; }
      if (selectedListing) { setSelectedListing(null); return; }
      if (showMyAds) { setShowMyAds(false); return; }
      if (showAuth) { setShowAuth(false); setPasswordRecovery(false); return; }
      if (showFavorites) { setShowFavorites(false); return; }
      CapacitorApp.exitApp();
    }).then((handle) => {
      if (disposed) handle.remove();
      else subscription = handle;
    }).catch((error) => console.warn("GoMarket native back-button listener unavailable:", error));
    return () => {
      disposed = true;
      subscription?.remove();
    };
  }, [showPhotoViewer, showAccessibility, showNotifications, reportingListing, sellerProfileId, showMessages, showAdmin, showSupport, showHelp, showForm, selectedListing, showMyAds, showAuth, showFavorites]);

  useEffect(() => {
    if (!LISTING_PROMOTIONS_ENABLED) {
      setFeaturedListingIds([]);
      return undefined;
    }
    let active = true;
    supabase.from("listing_promotions").select("listing_id")
      .eq("status", "active").lte("starts_at", new Date().toISOString()).gt("expires_at", new Date().toISOString())
      .then(({ data, error }) => {
        if (active && !error) setFeaturedListingIds((data || []).map(row => String(row.listing_id)));
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem("gomarket-accessibility-text", accessibilityText);
      localStorage.setItem("gomarket-accessibility-contrast", String(accessibilityContrast));
      localStorage.setItem("gomarket-accessibility-motion", String(accessibilityMotion));
    } catch {}
  }, [accessibilityText, accessibilityContrast, accessibilityMotion]);


  useEffect(() => {
    setSelectedPhotoIndex(0);
    setShowPhotoViewer(false);
  }, [selectedListing?.id]);
  useEffect(() => {
    const handleInstallPrompt = (event) => {
      event.preventDefault();
      setDeferredInstallPrompt(event);
    };
    const handleInstalled = () => {
      setIsAppInstalled(true);
      setDeferredInstallPrompt(null);
      setNotice(language === "KA" ? "GoMarket აპი წარმატებით დაინსტალირდა!" : language === "RU" ? "Приложение GoMarket успешно установлено!" : "GoMarket app installed successfully!");
    };
    window.addEventListener("beforeinstallprompt", handleInstallPrompt);
    window.addEventListener("appinstalled", handleInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", handleInstallPrompt);
      window.removeEventListener("appinstalled", handleInstalled);
    };
  }, [language]);

  useEffect(() => {
    const urls = selectedPhotos.map((file) => URL.createObjectURL(file));
    setPhotoPreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [selectedPhotos]);

  useEffect(() => {
    if (!selectedListing?.id || selectedListing.status !== "active" || selectedListing.user_id === user?.id) return;
    try {
      let visitorKey = sessionStorage.getItem("gomarket-viewer-key");
      if (!visitorKey) {
        visitorKey = crypto.randomUUID();
        sessionStorage.setItem("gomarket-viewer-key", visitorKey);
      }
      supabase.from("listing_views").insert({
        listing_id: selectedListing.id,
        visitor_key: visitorKey
      }).then(({ error }) => {
        // A duplicate means this browser session already counted this listing.
        if (error && error.code !== "23505") console.warn("Could not record listing view:", error.message);
      });
    } catch (error) {
      console.warn("Listing view tracking unavailable in this browser session.", error);
    }
  }, [selectedListing?.id, selectedListing?.status, selectedListing?.user_id, user?.id]);

  useEffect(() => {
    // INITIAL_SESSION supplies the persisted session; using it as the single
    // source avoids a getSession() race overwriting a newer auth event.
    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, session) => {
      const nextUserId = session?.user?.id ?? null;
      if (authUserIdRef.current !== nextUserId) myAdsLoadRequestRef.current += 1;
      if (authUserIdRef.current !== null && authUserIdRef.current !== nextUserId) {
        // Never keep the previous account's privileged dashboard visible while
        // the next account's admin allowlist check is still in flight.
        setIsAdmin(false);
        setShowAdmin(false);
        setShowMessages(false);
        setShowSupport(false);
        setActiveConversationId(null);
        // Clear account-scoped data and drafts before the next account renders.
        setShowMyAds(false);
        setMyAds([]);
        setServicePaymentOrders([]);
        setServicePaymentsLoading(false);
        setServicePaymentsAvailable(null);
        setSellerStats({ active: 0, sold: 0, conversations: 0, messages: 0, views: 0 });
        setSellerFollowers(0);
        setFeaturedListingIds([]);
        setNotifications([]);
        setUnreadMessages(0);
        setShowNotifications(false);
        setShowFavorites(false);
        setFavoriteIds([]);
        setFavoriteListings([]);
        setLoadingFavoriteListings(false);
        setSavedSearches([]);
        setSelectedSavedSearchId("");
        setSellerTrust({});
        setSelectedListing(null);
        setSellerProfileId(null);
        setReportingListing(null);
        setShowPhotoViewer(false);
        setSelectedPhotoIndex(0);
        setSelectedPhotos([]);
        setRemainingEditPhotos([]);
        setCategoryDetails({});
        setForm({ title: "", price: "", currency: "GEL", city: "Batumi", category: "Electronics", description: "", condition: "Used" });
        setHasListingDraft(false);
        setSavingListing(false);
        setShowHelp(false);
        setNotice("");
        setEditingListing(null);
        setShowForm(false);
      }
      authUserIdRef.current = nextUserId;
      setUser(session?.user ?? null);

      if (event === "INITIAL_SESSION" && !session?.user) {
        let dismissedForSession = false;
        try { dismissedForSession = sessionStorage.getItem("gomarket-welcome-dismissed") === "true"; } catch {}
        if (!dismissedForSession) setShowAuth(true);
      }

      const recoveryRedirect = new URLSearchParams(window.location.search).get("flow") === "recovery";
      if (event === "PASSWORD_RECOVERY" || (recoveryRedirect && session?.user)) {
        setPasswordRecovery(true);
        setShowAuth(true);
      } else if (event === "SIGNED_IN" && session?.user) {
        setPasswordRecovery(false);
        setShowAuth(false);
      } else if (event === "SIGNED_OUT") {
        setPasswordRecovery(false);
        setShowAuth(false);
        setShowMessages(false);
        setShowAdmin(false);
        setShowSupport(false);
        setActiveConversationId(null);
      }
    });

    return () => subscription.unsubscribe();
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const errorCode = params.get("error_code");
    if (errorCode !== "otp_expired" && errorCode !== "invalid_token") return;

    setPasswordRecovery(false);
    setShowAuth(true);
    setNotice(language === "KA"
      ? "პაროლის აღდგენის ბმული არასწორია ან ვადა გაუვიდა. მოითხოვეთ აღდგენის ახალი წერილი."
      : language === "RU"
        ? "Ссылка для сброса пароля недействительна или срок её действия истёк. Запросите новое письмо для сброса."
        : "This password reset link is invalid or has expired. Request a new reset email.");
    window.history.replaceState({}, document.title, window.location.pathname);
  }, []);

  // Record privacy-minimal activity while a signed-in user is actively using the app.
  // No IP address, device fingerprint, location, or browsing history is collected.
  useEffect(() => {
    if (!user?.id) return;
    const key = `gomarket-last-seen-${user.id}`;
    let lastAttemptAt = 0;
    const recordActivity = () => {
      const now = Date.now();
      if (now - lastAttemptAt < 5 * 60 * 1000) return;
      try {
        const previous = Number(localStorage.getItem(key) || 0);
        if (previous && now - previous < 5 * 60 * 1000) return;
      } catch {}
      lastAttemptAt = now;
      supabase.rpc("record_user_activity").then(({ error }) => {
        if (error) {
          console.warn("GoMarket activity tracking is not available yet:", error.message);
          return;
        }
        try { localStorage.setItem(key, String(now)); } catch {}
      });
    };
    const handleVisibility = () => {
      if (document.visibilityState === "visible") recordActivity();
    };
    recordActivity();
    window.addEventListener("focus", recordActivity);
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      window.removeEventListener("focus", recordActivity);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [user?.id]);

  useEffect(() => {
    let active = true;
    if (!user?.id) { setIsAdmin(false); return () => { active = false; }; }
    supabase.from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle()
      .then(({ data }) => { if (active) setIsAdmin(Boolean(data)); });
    return () => { active = false; };
  }, [user?.id]);

  useEffect(() => {
    if (!user?.id) { setUnreadMessages(0); return; }
    let active = true;
    async function refreshUnread() {
      const { data: chats, error: chatError } = await supabase.from("conversations").select("id")
        .or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`);
      if (chatError || !active) return;
      const ids = (chats || []).map(c => c.id);
      if (!ids.length) { setUnreadMessages(0); return; }
      const { count, error } = await supabase.from("messages").select("id", { count: "exact", head: true })
        .in("conversation_id", ids).neq("sender_id", user.id).is("read_at", null);
      if (!error && active) setUnreadMessages(count || 0);
    }
    refreshUnread();
    const channel = supabase.channel(`gomarket-unread-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, refreshUnread)
      .subscribe();
    return () => { active = false; supabase.removeChannel(channel); };
  }, [user?.id]);


  useEffect(() => {
    if (!user?.id) { setNotifications([]); return; }
    let active = true;
    async function loadNotifications() {
      const [{ data: chats, error: chatsError }, { data: systemRows, error: systemError }] = await Promise.all([
        supabase.from("conversations").select("id,listing_id").or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`),
        supabase.from("user_notifications").select("*").eq("user_id", user.id).is("read_at", null).order("created_at", { ascending: false }).limit(30)
      ]);
      if (chatsError || systemError || !active) return;
      const chatRows = chats || [];
      const ids = chatRows.map(row => row.id);
      const { data: messageRows, error: messagesError } = ids.length ? await supabase.from("messages")
        .select("id,conversation_id,body,sender_id,created_at,audio_url,image_url,read_at")
        .in("conversation_id", ids).neq("sender_id", user.id).is("read_at", null)
        .order("created_at", { ascending: false }).limit(20) : { data: [], error: null };
      if (messagesError || !active) return;
      const rows = messageRows || [];
      const senderIds = [...new Set(rows.map(row => row.sender_id))];
      const listingIds = [...new Set(chatRows.map(row => row.listing_id).filter(Boolean))];
      const [profiles, listingResult] = await Promise.all([
        senderIds.length ? supabase.from("profiles").select("id,display_name,avatar_url").in("id", senderIds) : Promise.resolve({ data: [] }),
        listingIds.length ? supabase.from("listings").select("id,title").in("id", listingIds) : Promise.resolve({ data: [] })
      ]);
      if (!active) return;
      const profileMap = new Map((profiles.data || []).map(row => [row.id, row]));
      const listingMap = new Map((listingResult.data || []).map(row => [row.id, row.title]));
      const chatMap = new Map(chatRows.map(row => [row.id, row]));
      const messageNotifications = rows.map(row => ({
        ...row, type: "message",
        senderName: profileMap.get(row.sender_id)?.display_name || ui("GoMarket user"),
        senderAvatar: profileMap.get(row.sender_id)?.avatar_url || "",
        listingTitle: listingMap.get(chatMap.get(row.conversation_id)?.listing_id) || ui("Your listing")
      }));
      const listingNotifications = (systemRows || []).map(row => ({ ...row, senderName: ui(row.title), listingTitle: ui("Listing update") }));
      setNotifications([...messageNotifications, ...listingNotifications].sort((a,b) => new Date(b.created_at)-new Date(a.created_at)));
    }
    loadNotifications();
    const channel = supabase.channel(`gomarket-notifications-${user.id}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, async payload => {
        const message = payload.new;
        if (!active || message?.sender_id === user.id || !message?.conversation_id) return;
        loadNotifications();
        if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
        const { data: conversation } = await supabase.from("conversations")
          .select("id,buyer_id,seller_id")
          .eq("id", message.conversation_id)
          .maybeSingle();
        if (!active || !conversation || ![conversation.buyer_id, conversation.seller_id].includes(user.id)) return;
        try {
          const notification = new Notification(ui("New message on GoMarket"), {
            body: ui("Open GoMarket to read your new message."),
            icon: "/favicon.ico",
            tag: `gomarket-message-${conversation.id}`
          });
          notification.onclick = () => {
            window.focus();
            setShowMyAds(false);
            setSelectedListing(null);
            setActiveConversationId(conversation.id);
            setShowMessages(true);
            notification.close();
          };
        } catch {}
      })
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "user_notifications", filter: `user_id=eq.${user.id}` }, payload => {
        loadNotifications();
        if (!document.hidden || !("Notification" in window) || Notification.permission !== "granted") return;
        try {
          const notification = new Notification(payload.new?.title || ui("GoMarket update"), {
            body: payload.new?.body || "",
            icon: "/favicon.ico",
            tag: `gomarket-update-${payload.new?.id || payload.new?.type || "general"}`
          });
          notification.onclick = async () => {
            window.focus();
            if (payload.new?.type === "listing_expiring") {
              setShowMyAds(true);
            } else if (payload.new?.listing_id) {
              const { data } = await supabase.from("listings").select("*").eq("id", payload.new.listing_id).maybeSingle();
              if (active && data) {
                setShowMyAds(false);
                setSelectedListing(data);
              }
            }
            notification.close();
          };
        } catch {}
      }).subscribe();
    return () => { active = false; supabase.removeChannel(channel); };
  }, [user?.id, language]);

  async function markAllNotificationsRead() {
    if (!user?.id || isMarkingNotificationsRead || notifications.length === 0) return;
    setIsMarkingNotificationsRead(true);
    const readAt = new Date().toISOString();
    try {
      const { data: chats, error: chatsError } = await supabase.from("conversations").select("id")
        .or(`buyer_id.eq.${user.id},seller_id.eq.${user.id}`);
      if (chatsError) throw chatsError;
      const conversationIds = (chats || []).map(row => row.id);
      const updates = [
        supabase.from("user_notifications").update({ read_at: readAt }).eq("user_id", user.id).is("read_at", null)
      ];
      if (conversationIds.length) {
        updates.push(
          supabase.from("messages").update({ read_at: readAt })
            .in("conversation_id", conversationIds).neq("sender_id", user.id).is("read_at", null)
        );
      }
      const results = await Promise.all(updates);
      const failed = results.find(result => result.error);
      if (failed?.error) throw failed.error;
      setNotifications([]);
      setUnreadMessages(0);
    } catch (error) {
      console.error("Unable to mark notifications as read:", error);
      setNotice(ui("We couldn't mark notifications as read. Please try again."));
    } finally {
      setIsMarkingNotificationsRead(false);
    }
  }

  async function requestNotificationPermission() {
    if (!("Notification" in window)) {
      setNotice(ui("This browser does not support desktop notifications."));
      return;
    }
    const permission = await Notification.requestPermission();
    setNotificationPermission(permission);
    if (permission !== "granted") setNotice(ui("Notifications are blocked by your browser. You can enable them in site settings."));
  }

  useEffect(() => {
    let active = true;
    const sellerIds = [...new Set(listings.map(item => item.user_id).filter(Boolean))];
    if (!sellerIds.length) { setSellerTrust({}); return () => { active = false; }; }
    async function loadSellerTrust() {
      const [profilesResult, reviewsResult] = await Promise.all([
        supabase.from("profiles").select("id,phone_verified,email_verified,created_at").in("id", sellerIds),
        supabase.from("seller_reviews").select("seller_id,rating").in("seller_id", sellerIds)
      ]);
      if (!active) return;
      const trust = {};
      (profilesResult.data || []).forEach(profile => {
        trust[profile.id] = { phoneVerified: Boolean(profile.phone_verified), emailVerified: Boolean(profile.email_verified), createdAt: profile.created_at || null, reviewCount: 0, averageRating: 0 };
      });
      const totals = {};
      (reviewsResult.data || []).forEach(review => {
        if (!totals[review.seller_id]) totals[review.seller_id] = { total: 0, count: 0 };
        totals[review.seller_id].total += Number(review.rating || 0);
        totals[review.seller_id].count += 1;
      });
      Object.entries(totals).forEach(([sellerId, summary]) => {
        trust[sellerId] = {
          ...(trust[sellerId] || { phoneVerified: false, emailVerified: false, createdAt: null }),
          reviewCount: summary.count,
          averageRating: summary.count ? summary.total / summary.count : 0
        };
      });
      setSellerTrust(trust);
    }
    loadSellerTrust();
    return () => { active = false; };
  }, [listings]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedSearch(search.trim().slice(0, 256)), 250);
    return () => window.clearTimeout(timer);
  }, [search]);

  useEffect(() => {
    const restoreFromLocation = () => {
      const filters = parseListingFiltersFromUrl(window.location.search);
      urlRestorePending.current = true;
      setSearch(filters.search);
      setDebouncedSearch(filters.search);
      setSelectedCategory(filters.selectedCategory);
      setActiveCategoryTile(filters.selectedCategory === "All" ? "All" : categoryTiles.find(item => item.category === filters.selectedCategory)?.label.EN || "");
      setFilterCity(filters.filterCity);
      setFilterCondition(filters.filterCondition);
      setFilterCurrency(filters.filterCurrency);
      setDetailFilters(filters.detailFilters);
      setMinPrice(filters.minPrice);
      setMaxPrice(filters.maxPrice);
      setSortBy(filters.sortBy);
      setShowFavorites(false);
    };
    window.addEventListener("popstate", restoreFromLocation);
    return () => window.removeEventListener("popstate", restoreFromLocation);
  }, []);

  useEffect(() => {
    const categoryPathActive = window.location.pathname.startsWith("/category/");
    const filters = {
      search: debouncedSearch,
      selectedCategory: categoryPathActive ? "All" : selectedCategory,
      filterCity, filterCondition, filterCurrency, minPrice, maxPrice, sortBy, detailFilters
    };
    const nextSearch = serializeListingFiltersToSearch(filters);
    const currentSearch = window.location.search;
    if (urlRestorePending.current) {
      urlRestorePending.current = false;
      if (currentSearch !== nextSearch) window.history.replaceState(window.history.state, "", `${window.location.pathname}${nextSearch}${window.location.hash}`);
      urlInitialized.current = true;
      return;
    }
    if (!urlInitialized.current) {
      urlInitialized.current = true;
      if (currentSearch !== nextSearch) window.history.replaceState(window.history.state, "", `${window.location.pathname}${nextSearch}${window.location.hash}`);
      return;
    }
    if (currentSearch !== nextSearch) window.history.pushState({ gomarketSearch: true }, "", `${window.location.pathname}${nextSearch}${window.location.hash}`);
  }, [debouncedSearch, selectedCategory, filterCity, filterCondition, filterCurrency, minPrice, maxPrice, sortBy, detailFilters]);

  async function requestListingPage(offset, append, requestId) {
    setListingLoadError(false);
    if (append) setLoadingMoreListings(true);
    else setLoadingListings(true);

    try {
      const { data, error } = await supabase.rpc("search_public_listings", {
        p_search: debouncedSearch || null,
        p_category: selectedCategory === "All" ? null : selectedCategory,
        p_city: filterCity === "All" ? null : filterCity,
        p_condition: filterCondition === "All" ? null : filterCondition,
        p_currency: filterCurrency,
        p_min_price: filterCurrency !== "All" && minPrice !== "" && Number.isFinite(Number(minPrice)) ? Number(minPrice) : null,
        p_max_price: filterCurrency !== "All" && maxPrice !== "" && Number.isFinite(Number(maxPrice)) ? Number(maxPrice) : null,
        p_sort: sortBy,
        p_offset: offset,
        p_limit: LISTING_PAGE_SIZE
      });

      if (error) throw error;
      if (requestId !== listingRequestId.current) return;

      const count = Number(data?.[0]?.total_count || 0);
      const page = (data || []).map((row) => row.listing).filter(Boolean);
      listingNextOffsetRef.current = offset + page.length;
      const activePage = getActivePublicListings(page).map((item) => ({
        ...item,
        emoji: categoryList.find((category) => category.name === item.category)?.icon || "📦"
      }));

      setListings((current) => {
        if (!append) return activePage;
        const seen = new Set(current.map((item) => String(item.id)));
        return [...current, ...activePage.filter((item) => !seen.has(String(item.id)))];
      });
      setTotalListingCount(count);
      setHasMoreListings(listingNextOffsetRef.current < count);
    } catch (error) {
      if (requestId === listingRequestId.current) {
        console.error("Could not load GoMarket listings:", error.message);
        setListingLoadError(true);
      }
    } finally {
      if (requestId === listingRequestId.current) {
        setLoadingListings(false);
        setLoadingMoreListings(false);
      }
    }
  }

  useEffect(() => {
    const requestId = ++listingRequestId.current;
    loadMoreRequestRef.current = null;
    listingNextOffsetRef.current = 0;
    setListings([]);
    setListingLoadError(false);
    setHasMoreListings(false);
    setLoadingMoreListings(false);
    requestListingPage(0, false, requestId);
    return () => {
      if (listingRequestId.current === requestId) listingRequestId.current += 1;
    };
  }, [selectedCategory, filterCity, filterCondition, filterCurrency, minPrice, maxPrice, sortBy, debouncedSearch]);

  async function loadMoreListings() {
    if (!hasMoreListings || loadingMoreListings || loadingListings) return;
    const requestId = listingRequestId.current;
    if (loadMoreRequestRef.current === requestId) return;
    loadMoreRequestRef.current = requestId;
    try {
      await requestListingPage(listingNextOffsetRef.current, true, requestId);
    } finally {
      if (loadMoreRequestRef.current === requestId) loadMoreRequestRef.current = null;
    }
  }

  useEffect(() => {
    let active = true;
    if (!user?.id) {
      setFavoriteIds([]);
      setFavoriteListings([]);
      setLoadingFavoriteListings(false);
      setShowFavorites(false);
      return () => { active = false; };
    }

    // Never leave the previous account's saved listings visible while the
    // next account's favorites are loading.
    setFavoriteIds([]);
    setFavoriteListings([]);

    let refreshVersion = 0;
    const refreshFavorites = async () => {
      const currentVersion = ++refreshVersion;
      setLoadingFavoriteListings(true);
      const rows = [];
      const pageSize = 500;
      let offset = 0;
      while (active && currentVersion === refreshVersion) {
        const { data, error } = await supabase.from("favorites")
          .select("listing_id, listing:listings(*)")
          .eq("user_id", user.id)
          .order("created_at", { ascending: false })
          .order("listing_id", { ascending: false })
          .range(offset, offset + pageSize - 1);
        if (error) {
          console.warn("Could not load saved listings:", error.message);
          if (active && currentVersion === refreshVersion) setLoadingFavoriteListings(false);
          return;
        }
        const page = data || [];
        rows.push(...page);
        if (page.length < pageSize) break;
        offset += pageSize;
      }
      if (!active || currentVersion !== refreshVersion) return;

      const now = Date.now();
      const saved = getActivePublicListings(rows.map((row) => row.listing).filter(Boolean))
        .filter((listing) => !listing.expires_at || new Date(listing.expires_at).getTime() > now)
        .map((item) => ({
          ...item,
          emoji: categoryList.find((category) => category.name === item.category)?.icon || "📦"
        }));
      setFavoriteIds(rows.map((row) => String(row.listing_id)));
      setFavoriteListings(saved);
      setLoadingFavoriteListings(false);
    };

    refreshFavorites();
    const channel = supabase.channel(`gomarket-favorites-${user.id}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "favorites", filter: `user_id=eq.${user.id}` }, refreshFavorites)
      .subscribe();
    return () => {
      active = false;
      supabase.removeChannel(channel);
    };
  }, [user?.id]);

  useEffect(() => { try { localStorage.setItem("gomarket-language", language); } catch {} }, [language]);
  useEffect(() => {
    document.documentElement.lang = language === "KA" ? "ka" : language === "RU" ? "ru" : "en";
  }, [language]);

  const t = translations[language];
  const ui = (value) => tr(language, value);
  const priceFilterHint = language === "KA" ? "ფასის ფილტრისთვის აირჩიე ვალუტა." : language === "RU" ? "Выберите валюту, чтобы включить фильтр цены." : "Choose a currency to enable price ranges and price sorting.";

  const filteredListings = useMemo(() => {
    const term = debouncedSearch.trim();
    const results = listings.filter((item) => {
      return matchesListingSearch(item, term)
        && (selectedCategory === "All" || item.category === selectedCategory)
        && (filterCity === "All" || normalizeCityName(item.city) === normalizeCityName(filterCity))
        && (filterCondition === "All" || (item.condition || "Used") === filterCondition)
        && matchesPriceFilters(item, { currency: filterCurrency, minPrice, maxPrice })
        && matchesCategoryFilters(item, detailFilters, selectedCategory);
    });
    return results.sort((left, right) => {
      if (filterCurrency !== "All" && sortBy === "price-low") return getComparableListingPrice(left) - getComparableListingPrice(right);
      if (filterCurrency !== "All" && sortBy === "price-high") return getComparableListingPrice(right) - getComparableListingPrice(left);
      if (term) {
        const relevance = getListingSearchScore(right, term) - getListingSearchScore(left, term);
        if (relevance) return relevance;
      }
      return new Date(right.created_at || 0).getTime() - new Date(left.created_at || 0).getTime();
    });
  }, [listings, debouncedSearch, selectedCategory, filterCity, filterCondition, filterCurrency, minPrice, maxPrice, detailFilters, sortBy]);

  const displayedListings = showFavorites ? favoriteListings : filteredListings;

  function getCurrentSearchFilters() {
    return { search, selectedCategory, filterCity, filterCondition, filterCurrency, detailFilters, minPrice, maxPrice, sortBy };
  }

  async function saveCurrentSearch() {
    const filters = getCurrentSearchFilters();
    if (!hasSearchCriteria(filters)) return;
    const next = addSavedSearch(savedSearches, filters);
    if (!writeSavedSearches(window.localStorage, getSavedSearchStorageKey(user?.id), next)) {
      setNotice(ui("Could not save this search on this device."));
      return;
    }
    if (!user?.id) {
      setSavedSearches(next);
      setSelectedSavedSearchId(next[0]?.id || "");
      setNotice(ui("Search saved on this device."));
      return;
    }

    const { data, error } = await supabase.from("saved_searches").upsert({
      user_id: user.id,
      name: next[0].name,
      filters: next[0].filters
    }, { onConflict: "user_id,filters" }).select("id,name,filters,created_at").single();
    if (error) {
      console.warn("Could not save search to account:", error.message);
      setSavedSearches(next);
      setSelectedSavedSearchId(next[0]?.id || "");
      setNotice(ui("Search saved on this device. Account sync will retry when you return."));
      return;
    }
    const savedRow = { id: data.id, name: data.name, createdAt: data.created_at || "", filters: data.filters || filters };
    const synced = mergeSavedSearches([savedRow], next.slice(1));
    writeSavedSearches(window.localStorage, getSavedSearchStorageKey(user.id), synced);
    setSavedSearches(synced);
    setSelectedSavedSearchId(savedRow.id);
    setNotice(ui("Search saved to your account."));
  }

  function applySavedSearch() {
    const saved = savedSearches.find(item => item.id === selectedSavedSearchId);
    if (!saved) return;
    const filters = restoreSearchSnapshot(saved);
    setSearch(filters.search);
    setSelectedCategory(filters.selectedCategory);
    setActiveCategoryTile(filters.selectedCategory === "All" ? "All" : categoryTiles.find(item => item.category === filters.selectedCategory)?.label.EN || "");
    setFilterCity(filters.filterCity);
    setFilterCondition(filters.filterCondition);
    setFilterCurrency(filters.filterCurrency);
    setDetailFilters(filters.detailFilters);
    setMinPrice(filters.minPrice);
    setMaxPrice(filters.maxPrice);
    setSortBy(filters.sortBy);
    setShowFavorites(false);
    document.querySelector(".listings-section")?.scrollIntoView({ behavior: "smooth", block: "start" });
    setNotice(ui("Saved search applied."));
  }

  async function deleteSelectedSavedSearch() {
    if (!selectedSavedSearchId) return;
    if (user?.id && /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(selectedSavedSearchId)) {
      const { error } = await supabase.from("saved_searches").delete()
        .eq("id", selectedSavedSearchId).eq("user_id", user.id);
      if (error) {
        setNotice(ui("Could not delete this saved search. Please try again."));
        return;
      }
    }
    const next = removeSavedSearch(savedSearches, selectedSavedSearchId);
    if (!writeSavedSearches(window.localStorage, getSavedSearchStorageKey(user?.id), next)) {
      setNotice(ui("Could not update saved searches on this device."));
      return;
    }
    setSavedSearches(next);
    setSelectedSavedSearchId("");
    setNotice(ui("Saved search deleted."));
  }

  function updateForm(event) {
    setForm((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  function updateCategoryDetails(event) {
    setCategoryDetails((current) => ({ ...current, [event.target.name]: event.target.value }));
  }

  function moveSelectedPhoto(index, direction) {
    setSelectedPhotos((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const reordered = [...current];
      [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
      return reordered;
    });
  }

  async function publishListing(event) {
    event.preventDefault();

    if (!user) {
      setShowForm(false);
      setShowAuth(true);
      return;
    }

    const categoryError = validateCategoryDetails(form.category, categoryDetails);
    if (categoryError) { setNotice(ui(categoryError)); return; }

    const invalidPhoto = selectedPhotos.some(file =>
      !["image/jpeg", "image/png", "image/webp"].includes(file.type) ||
      file.size <= 0 || file.size > 5 * 1024 * 1024
    );
    if (invalidPhoto) {
      setNotice(ui("Only JPG, PNG or WebP photos up to 5 MB are allowed."));
      return;
    }
    const keptPhotoUrls = editingListing ? remainingEditPhotos : [];
    if (selectedPhotos.length + keptPhotoUrls.length > 5) {
      setNotice(ui("A listing can have up to 5 photos in total. Remove some existing photos before adding more."));
      return;
    }
    if (savingListing || listingSubmitInFlight.current) return;
    // Lock before the duplicate lookup so rapid taps cannot start parallel publishes.
    listingSubmitInFlight.current = true;
    setSavingListing(true);

    const ownerId = user.id;
    const isCurrentOwner = () => currentUserIdRef.current === ownerId;
    const staleAccountError = () => Object.assign(new Error("Listing submission cancelled after account change."), { code: "STALE_LISTING_SUBMISSION" });

    // Warn about likely duplicate active ads from this seller before uploading photos.
    try {
      const { data: existingAds, error: duplicateLookupError } = await supabase
        .from("listings")
        .select("id,title,price,category,city,status")
        .eq("user_id", ownerId)
        .eq("category", form.category)
        .eq("status", "active")
        .limit(100);
      if (!isCurrentOwner()) {
        listingSubmitInFlight.current = false;
        setSavingListing(false);
        return;
      }
      if (duplicateLookupError) throw duplicateLookupError;
      const newTitle = normalizeSearchText(form.title);
      const newWords = new Set(newTitle.split(" ").filter((word) => word.length > 2));
      const possibleDuplicate = (existingAds || []).find((item) => {
        if (editingListing && String(item.id) === String(editingListing.id)) return false;
        const oldTitle = normalizeSearchText(item.title);
        if (!newTitle || !oldTitle) return false;
        if (newTitle === oldTitle) return true;
        const oldWords = new Set(oldTitle.split(" ").filter((word) => word.length > 2));
        const overlap = [...newWords].filter((word) => oldWords.has(word)).length;
        const similarity = overlap / Math.max(newWords.size, oldWords.size, 1);
        const samePrice = Number(item.price || 0) === Number(form.price || 0);
        return similarity >= 0.8 && (samePrice || normalizeCityName(item.city) === normalizeCityName(form.city));
      });
      if (possibleDuplicate && !window.confirm(ui("You may already have a similar active ad:") + " “" + possibleDuplicate.title + "”. " + ui("Do you still want to publish this ad?"))) {
        listingSubmitInFlight.current = false;
        setSavingListing(false);
        return;
      }
    } catch (duplicateError) {
      console.warn("Duplicate listing check could not be completed:", duplicateError.message);
      if (isCurrentOwner()) {
        setNotice(ui("We could not check for duplicate ads. You can still continue."));
        window.setTimeout(() => setNotice(""), 3500);
      }
    }

    if (!isCurrentOwner()) {
      listingSubmitInFlight.current = false;
      setSavingListing(false);
      return;
    }

    const photoUrls = [];
    const uploadedPaths = [];

    try {
      for (let index = 0; index < selectedPhotos.length; index += 1) {
        const file = selectedPhotos[index];
        const safeName = file.name.replace(/[^a-zA-Z0-9._-]/g, "_");
        const path = `${ownerId}/${Date.now()}-${index}-${safeName}`;
        const { error: uploadError } = await supabase.storage
          .from("listing-photos")
          .upload(path, file, { cacheControl: "3600", upsert: false, contentType: file.type });

        if (uploadError) throw uploadError;
        uploadedPaths.push(path);
        if (!isCurrentOwner()) throw staleAccountError();

        const { data: publicData } = supabase.storage.from("listing-photos").getPublicUrl(path);
        photoUrls.push(publicData.publicUrl);
      }

      const listingPayload = buildListingPayload(form, categoryDetails, keptPhotoUrls, photoUrls);
      const query = editingListing
        ? supabase.from("listings").update(listingPayload).eq("id", editingListing.id).eq("user_id", ownerId)
        : supabase.from("listings").insert({ ...listingPayload, user_id: ownerId });
      const { data, error } = await query.select().single();

      if (error) throw error;

      // Clean up removed objects only after the listing update has succeeded.
      if (editingListing) {
        const removedPaths = getRemovedListingStoragePaths(editingListing.photo_urls || [], keptPhotoUrls, ownerId);
        if (removedPaths.length) {
          const cleanupResult = await cleanupRemovedListingPhotos({
            supabase, listingId: editingListing.id, updatedDetails: data.details, removedPaths
          });
          if (cleanupResult.error) console.warn("Listing updated, but photo cleanup was skipped or incomplete:", cleanupResult.error.message);
        }
      }

      if (!isCurrentOwner()) return;

      const newListing = {
        ...data,
        emoji: categoryList.find((item) => item.name === data.category)?.icon || "📦"
      };
      setListings((current) => editingListing
        ? current.map((item) => String(item.id) === String(newListing.id) ? newListing : item)
        : [newListing, ...current]);
      if (!editingListing) setTotalListingCount((count) => count + 1);
      setMyAds((current) => editingListing
        ? current.map((item) => String(item.id) === String(newListing.id) ? newListing : item)
        : [newListing, ...current]);
      if (!editingListing) {
        clearListingDraft(window.localStorage, ownerId);
        setHasListingDraft(false);
      }
      setShowForm(false);
      setEditingListing(null);
      setSelectedCategory("All");
      setSearch("");
      setSelectedPhotos([]);
      setRemainingEditPhotos([]);
      setCategoryDetails({});
      setForm({ title: "", price: "", currency: "GEL", city: "Batumi", category: "Electronics", description: "", condition: "Used" });
      setNotice(editingListing ? ui("Your ad has been updated.") : t.success);
      window.setTimeout(() => setNotice(""), 3500);
    } catch (error) {
      const cleanupResult = await cleanupUploadedListingPhotos({ supabase, uploadedPaths });
      if (cleanupResult.error) {
        console.warn("GoMarket could not safely clean up photos after a failed listing save:", cleanupResult.error);
      }
      if (currentUserIdRef.current === ownerId) setNotice(ui(cleanupResult.error
        ? "Your ad could not be saved. Some uploaded photos may remain temporarily; please contact support if this continues."
        : "Could not save your ad. Please try again."));
      if (currentUserIdRef.current === ownerId) window.setTimeout(() => setNotice(""), 5000);
    } finally {
      listingSubmitInFlight.current = false;
      setSavingListing(false);
    }
  }

  async function startConversation(listing, starterMessage = "") {
    if (!user) {
      // Close the listing details first so the sign-in dialog is never hidden
      // behind it on browsers with unusual modal stacking behavior.
      setSelectedListing(null);
      setShowAuth(true);
      return;
    }

    const ownerId = user.id;
    if (!listing.user_id || listing.user_id === ownerId) {
      setNotice(listing.user_id === ownerId ? ui("This is your own listing.") : ui("Messaging is available on seller-published ads."));
      window.setTimeout(() => setNotice(""), 3500);
      return;
    }

    const requestKey = `${ownerId}:${listing.id}`;
    if (conversationStartInFlightRef.current.has(requestKey)) return;
    conversationStartInFlightRef.current.add(requestKey);
    const isCurrentOwner = () => currentUserIdRef.current === ownerId;
    const showStartError = () => {
      if (!isCurrentOwner()) return;
      setNotice(ui("Could not start this conversation. Please try again."));
      window.setTimeout(() => setNotice(""), 5000);
    };

    try {
      const { data: existing, error: lookupError } = await supabase
        .from("conversations")
        .select("id")
        .eq("listing_id", listing.id)
        .eq("buyer_id", ownerId)
        .maybeSingle();

      if (!isCurrentOwner()) return;
      if (lookupError) {
        showStartError();
        return;
      }

      let conversationId = existing?.id;
      if (!conversationId) {
        const { data: created, error: createError } = await supabase
          .from("conversations")
          .insert({
            listing_id: listing.id,
            buyer_id: ownerId,
            seller_id: listing.user_id
          })
          .select("id")
          .single();

        if (!isCurrentOwner()) return;
        if (createError || !created?.id) {
          // A concurrent tab/request may have created the unique conversation first.
          const { data: recovered, error: recoveryError } = await supabase
            .from("conversations")
            .select("id")
            .eq("listing_id", listing.id)
            .eq("buyer_id", ownerId)
            .maybeSingle();

          if (!isCurrentOwner()) return;
          if (recoveryError || !recovered?.id) {
            showStartError();
            return;
          }
          conversationId = recovered.id;
        } else {
          conversationId = created.id;
        }
      }

      if (starterMessage) {
        const { error: messageError } = await supabase.from("messages").insert({
          conversation_id: conversationId,
          sender_id: ownerId,
          body: starterMessage
        });
        if (!isCurrentOwner()) return;
        if (messageError) {
          setNotice(ui("Chat opened, but your starter message could not be sent. Please try again."));
          window.setTimeout(() => setNotice(""), 5000);
        }
      }

      if (!isCurrentOwner()) return;
      closeListingDetails();
      setActiveConversationId(conversationId);
      setShowMessages(true);
    } catch (error) {
      console.warn("Could not start GoMarket conversation:", error?.message || error);
      showStartError();
    } finally {
      conversationStartInFlightRef.current.delete(requestKey);
    }
  }

  function openListingDetails(item) {
    setSellerProfileId(null);
    setSelectedPhotoIndex(0);
    setShowPhotoViewer(false);
    const target = seoListingPath(item);
    const nextUrl = target + window.location.search + window.location.hash;
    if (window.location.pathname !== target) {
      window.history.pushState({ gomarketAd: true }, "", nextUrl);
    }
    lastSyncedRouteRef.current = target + window.location.search;
    setSelectedListing(item);
  }

  function closeListingDetails() {
    if (window.location.pathname.startsWith("/ad/")) {
      if (window.history.state?.gomarketAd) {
        window.history.back();
      } else {
        const nextUrl = "/" + window.location.search + window.location.hash;
        window.history.replaceState({}, "", nextUrl);
        lastSyncedRouteRef.current = "/" + window.location.search;
      }
    }
    setSelectedListing(null);
  }

  function navigateToCategory(category) {
    const target = category === "All" ? "/" : seoCategoryPath(category);
    const nextUrl = new URL(target, window.location.origin);
    const params = new URLSearchParams(window.location.search);
    params.delete("category");
    nextUrl.search = params.toString();
    nextUrl.hash = window.location.hash;
    if (window.location.pathname + window.location.search !== nextUrl.pathname + nextUrl.search) {
      window.history.pushState({ gomarketCategory: true }, "", nextUrl.pathname + nextUrl.search + nextUrl.hash);
    }
    lastSyncedRouteRef.current = nextUrl.pathname + nextUrl.search;
    setSelectedListing(null);
    setSelectedCategory(category);
    setDetailFilters({});
    const tile = categoryTiles.find(entry => entry.category === category);
    setActiveCategoryTile(category === "All" ? "All" : tile?.label.EN || "");
    setShowFavorites(false);
  }

  function changeListingPhoto(direction) {
    const count = selectedListing?.photo_urls?.length || 0;
    if (count < 2) return;
    setSelectedPhotoIndex((current) => (current + direction + count) % count);
  }

  useEffect(() => {
    const handleDialogKeys = (event) => {
      if (event.key !== "Escape") {
        if (showPhotoViewer && (event.key === "ArrowRight" || event.key === "ArrowLeft")) {
          event.preventDefault();
          changeListingPhoto(event.key === "ArrowRight" ? 1 : -1);
        }
        return;
      }
      if (showMessages) return; // Messages manages its own topmost overlays and focus trap.
      event.preventDefault();
      if (showPhotoViewer) setShowPhotoViewer(false);
      else if (showAccessibility) setShowAccessibility(false);
      else if (showNotifications) setShowNotifications(false);
      else if (reportingListing) setReportingListing(null);
      else if (sellerProfileId) setSellerProfileId(null);
      else if (showAdmin) setShowAdmin(false);
      else if (showSupport) setShowSupport(false);
      else if (showHelp) setShowHelp(false);
      else if (showForm) { setShowForm(false); setEditingListing(null); setSelectedPhotos([]); setRemainingEditPhotos([]); }
      else if (selectedListing) closeListingDetails();
      else if (showMyAds) setShowMyAds(false);
      else if (showAuth) { setShowAuth(false); setPasswordRecovery(false); }
      else if (showFavorites) setShowFavorites(false);
    };
    window.addEventListener("keydown", handleDialogKeys);
    return () => window.removeEventListener("keydown", handleDialogKeys);
  }, [showPhotoViewer, showMessages, showAccessibility, showNotifications, reportingListing, sellerProfileId, showAdmin, showSupport, showHelp, showForm, selectedListing, showMyAds, showAuth, showFavorites]);

  async function shareListing(listing) {
    const shareUrl = new URL(seoListingPath(listing), window.location.origin);
    const shareData = {
      title: listing.title || "GoMarket listing",
      text: `${listing.title || "Check out this listing"} on GoMarket`,
      url: shareUrl.toString()
    };
    try {
      if (navigator.share) {
        await navigator.share(shareData);
      } else if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(shareData.url);
        setNotice(ui("Listing link copied. Share it with friends!"));
        window.setTimeout(() => setNotice(""), 3000);
      } else {
        window.prompt(ui("Copy this listing link:"), shareData.url);
      }
    } catch (error) {
      if (error?.name !== "AbortError") {
        setNotice(ui("Could not share this listing. Please try again."));
        window.setTimeout(() => setNotice(""), 3000);
      }
    }
  }

  useEffect(() => {
    const siteUrl = window.location.origin;
    const homeTitle = "GoMarket — Buy and Sell Across Georgia";
    const homeDescription = "Buy and sell across Georgia with GoMarket. Find local deals on cars, electronics, furniture, fashion, jobs and property in Batumi, Tbilisi and beyond.";
    const listing = selectedListing;
    const categoryMatch = window.location.pathname.match(/^\/category\/([^/]+)/);
    const categoryName = categoryMatch
      ? Object.entries(seoCategorySlugs).find(([, slug]) => slug === categoryMatch[1])?.[0]
      : "";
    const clean = (value) => String(value || "").replace(/\s+/g, " ").trim();
    const title = listing
      ? `${clean(listing.title) || "Local listing"} | GoMarket Georgia`
      : categoryName ? `Buy and Sell ${categoryName} in Georgia | GoMarket` : homeTitle;
    const description = listing
      ? clean([listing.title, listing.category, listing.city, listing.price != null ? `${listing.price} ${listing.currency || "GEL"}` : "", listing.description].filter(Boolean).join(" · ")).slice(0, 300)
      : categoryName
        ? `Browse ${categoryName.toLowerCase()} for sale across Georgia on GoMarket. Find local listings in Batumi, Tbilisi, Kutaisi and more.`
        : homeDescription;
    const pageUrl = listing
      ? `${siteUrl}${window.location.pathname.startsWith("/ad/") ? window.location.pathname : seoListingPath(listing)}`
      : categoryName ? `${siteUrl}/category/${categoryMatch[1]}` : `${siteUrl}/`;
    const image = listing?.photo_urls?.find((url) => typeof url === "string" && url.startsWith("https://")) || `${siteUrl}/gomarket-logo.svg`;
    document.title = title;
    const setMeta = (selector, attribute, value) => {
      let element = document.head.querySelector(selector);
      if (!element) {
        element = document.createElement("meta");
        const [key, name] = selector.match(/(name|property)="([^"]+)"/).slice(1);
        element.setAttribute(key, name);
        document.head.appendChild(element);
      }
      element.setAttribute("content", value);
    };
    const canonical = document.head.querySelector('link[rel="canonical"]') || document.head.appendChild(Object.assign(document.createElement("link"), { rel: "canonical" }));
    canonical.href = pageUrl;
    setMeta('meta[name="description"]', "name", description);
    setMeta('meta[property="og:title"]', "property", title);
    setMeta('meta[property="og:description"]', "property", description);
    setMeta('meta[property="og:url"]', "property", pageUrl);
    setMeta('meta[property="og:image"]', "property", image);
    setMeta('meta[name="twitter:card"]', "name", "summary_large_image");
    setMeta('meta[name="twitter:title"]', "name", title);
    setMeta('meta[name="twitter:description"]', "name", description);
    return () => {
      document.title = homeTitle;
      canonical.href = `${siteUrl}/`;
    };
  }, [selectedListing, selectedCategory]);

  useEffect(() => {
    if (loadingListings) return undefined;
    let active = true;
    const syncRoute = async (force = false) => {
      const requestId = ++routeSyncRequestRef.current;
      const path = window.location.pathname;
      const routeKey = path + window.location.search;
      if (!force && lastSyncedRouteRef.current === routeKey) return;
      lastSyncedRouteRef.current = routeKey;

      const adMatch = path.match(/^\/ad\/([^/]+)/);
      const queryListingId = new URLSearchParams(window.location.search).get("listing");
      if (adMatch || queryListingId) {
        let id = adMatch ? adMatch[1] : queryListingId;
        try { id = decodeURIComponent(id); } catch {}
        if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)) {
          setSelectedListing(null);
          return;
        }
        let item = listings.find(listing => String(listing.id) === id);
        if (!item) {
          const { data, error } = await supabase.from("listings").select("*")
            .eq("id", id).eq("status", "active").or("expires_at.is.null,expires_at.gt." + new Date().toISOString()).maybeSingle();
          if (error) console.warn("Could not load shared GoMarket listing:", error.message);
          item = data;
        }
        if (!active || requestId !== routeSyncRequestRef.current) return;
        if (item) {
          setSelectedListing({
            ...item,
            emoji: categoryList.find(category => category.name === item.category)?.icon || "📦"
          });
          const target = seoListingPath(item);
          if ((queryListingId && !adMatch) || (adMatch && path !== target)) {
            const cleanUrl = new URL(window.location.href);
            cleanUrl.searchParams.delete("listing");
            window.history.replaceState({}, "", target + cleanUrl.search + cleanUrl.hash);
            lastSyncedRouteRef.current = target + cleanUrl.search;
          }
        } else {
          setSelectedListing(null);
        }
        return;
      }

      setSelectedListing(null);
      const categoryMatch = path.match(/^\/category\/([^/]+)/);
      if (categoryMatch) {
        const category = Object.entries(seoCategorySlugs).find(([, slug]) => slug === categoryMatch[1])?.[0];
        if (category) {
          setSelectedCategory(category);
          setDetailFilters({});
          const tile = categoryTiles.find(entry => entry.category === category);
          setActiveCategoryTile(tile?.label.EN || "");
          setShowFavorites(false);
          return;
        }
      }
      if (path === "/" && !new URLSearchParams(window.location.search).has("category")) {
        setSelectedCategory("All");
        setActiveCategoryTile("All");
      }
    };
    void syncRoute(true);
    const handlePopState = () => { void syncRoute(true); };
    window.addEventListener("popstate", handlePopState);
    return () => {
      active = false;
      window.removeEventListener("popstate", handlePopState);
    };
  }, [listings, loadingListings]);

  function openPostForm() {
    if (!user) {
      setShowAuth(true);
      return;
    }
    const draft = readListingDraft(window.localStorage, user.id);
    const defaults = { title: "", price: "", currency: "GEL", city: "Batumi", category: "Electronics", description: "", condition: "Used" };
    setEditingListing(null);
    setSelectedPhotos([]);
    setRemainingEditPhotos([]);
    setHasListingDraft(Boolean(draft));
    if (draft) {
      const category = categoryList.some((item) => item.name === draft.form.category) ? draft.form.category : defaults.category;
      const city = cities.includes(draft.form.city) ? draft.form.city : defaults.city;
      setForm({ ...defaults, ...draft.form, category, city, currency: draft.form.currency === "USD" ? "USD" : "GEL" });
      setCategoryDetails(draft.categoryDetails || {});
      setNotice(ui("Draft restored. Photos must be selected again before publishing."));
    } else {
      setCategoryDetails({});
      setForm(defaults);
    }
    setShowForm(true);
  }

  function saveListingDraft() {
    if (!user?.id || editingListing) return;
    const saved = writeListingDraft(window.localStorage, user.id, form, categoryDetails);
    if (!saved) {
      setNotice(ui("Could not save your draft on this device."));
      return;
    }
    setHasListingDraft(true);
    setShowForm(false);
    setSelectedPhotos([]);
    setRemainingEditPhotos([]);
    setNotice(ui("Draft saved on this device. Photos are not saved; add them again when you publish."));
    window.setTimeout(() => setNotice(""), 5000);
  }

  function discardListingDraft() {
    if (!user?.id || !clearListingDraft(window.localStorage, user.id)) {
      setNotice(ui("Could not save your draft on this device."));
      return;
    }
    setHasListingDraft(false);
    setShowForm(false);
    setSelectedPhotos([]);
    setRemainingEditPhotos([]);
    setNotice(ui("Draft discarded."));
    window.setTimeout(() => setNotice(""), 3500);
  }

  async function openMyAds() {
    if (!user?.id) {
      setShowAuth(true);
      return;
    }
    const ownerId = user.id;
    const requestId = ++myAdsLoadRequestRef.current;
    const isCurrentRequest = () => requestId === myAdsLoadRequestRef.current && authUserIdRef.current === ownerId;
    const pageSize = 500;
    const ownAds = [];
    for (let offset = 0; ; offset += pageSize) {
      const { data, error } = await supabase.from("listings").select("*")
        .eq("user_id", ownerId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .range(offset, offset + pageSize - 1);
      if (!isCurrentRequest()) return;
      if (error) {
        setNotice(ui("Could not load your ads."));
        return;
      }
      const page = data || [];
      ownAds.push(...page);
      if (page.length < pageSize) break;
    }

    const ownIds = ownAds.map((item) => item.id);
    const viewCounts = new Map();
    for (let idOffset = 0; idOffset < ownIds.length; idOffset += 100) {
      const listingIds = ownIds.slice(idOffset, idOffset + 100);
      for (let offset = 0; ; offset += pageSize) {
        const { data: viewRows, error: viewsError } = await supabase
          .from("listing_views").select("listing_id")
          .in("listing_id", listingIds)
          .range(offset, offset + pageSize - 1);
        if (!isCurrentRequest()) return;
        if (viewsError) {
          console.warn("Could not load listing view counts:", viewsError.message);
          break;
        }
        const page = viewRows || [];
        page.forEach((row) => viewCounts.set(row.listing_id, (viewCounts.get(row.listing_id) || 0) + 1));
        if (page.length < pageSize) break;
      }
    }
    const adsWithViews = ownAds.map((item) => ({
      ...item,
      viewCount: viewCounts.get(item.id) || 0,
      emoji: categoryList.find((category) => category.name === item.category)?.icon || "📦"
    }));
    if (!isCurrentRequest()) return;
    setMyAds(adsWithViews);

    const { data: sellerChats, error: chatsError } = await supabase
      .from("conversations").select("id").eq("seller_id", ownerId);
    if (!isCurrentRequest()) return;
    let receivedMessages = 0;
    const chatIds = (sellerChats || []).map((chat) => chat.id);
    if (!chatsError && chatIds.length) {
      const { count, error: messageCountError } = await supabase
        .from("messages").select("id", { count: "exact", head: true })
        .in("conversation_id", chatIds).neq("sender_id", ownerId);
      if (!isCurrentRequest()) return;
      if (!messageCountError) receivedMessages = count || 0;
    }
    if (!isCurrentRequest()) return;
    setSellerStats({
      active: ownAds.filter((item) => item.status === "active").length,
      sold: ownAds.filter((item) => item.status === "sold").length,
      conversations: chatsError ? 0 : chatIds.length,
      messages: receivedMessages,
      views: adsWithViews.reduce((total, item) => total + item.viewCount, 0)
    });
    const { data: followerTotal, error: followerError } = await supabase.rpc("get_seller_follower_count", { p_seller_id: ownerId });
    if (!isCurrentRequest()) return;
    setSellerFollowers(followerError ? 0 : Number(followerTotal || 0));
    setShowMyAds(true);
  }

  function startEditingAd(item) {
    setEditingListing(item);
    setForm({
      title: item.title || "",
      price: String(item.price ?? ""),
      currency: item.currency === "USD" ? "USD" : "GEL",
      city: item.city || "Batumi",
      category: item.category || "Electronics",
      description: item.description || "",
      condition: item.condition || "Used"
    });
    setCategoryDetails(item.details || {});
    setRemainingEditPhotos([...(item.photo_urls || [])]);
    setSelectedPhotos([]);
    setShowMyAds(false);
    setShowForm(true);
  }

  function moveRemainingPhoto(index, direction) {
    setRemainingEditPhotos((current) => {
      const target = index + direction;
      if (target < 0 || target >= current.length) return current;
      const reordered = [...current];
      [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
      return reordered;
    });
  }

  async function toggleAdPause(item) {
    const update = getSellerPauseUpdate(item);
    if (!update) return;
    const isPaused = isSellerPaused(item);
    const { data, error } = await supabase.from("listings").update(update)
      .eq("id", item.id).eq("user_id", user.id).eq("status", item.status).select().single();
    if (error) {
      setNotice(ui("Could not update this ad."));
      window.setTimeout(() => setNotice(""), 4000);
      return;
    }
    const updated = { ...data, emoji: categoryList.find((category) => category.name === data.category)?.icon || "📦" };
    setMyAds((current) => current.map((ad) => String(ad.id) === String(item.id) ? updated : ad));
    setListings((current) => isPaused ? [updated, ...current.filter((ad) => String(ad.id) !== String(item.id))] : current.filter((ad) => String(ad.id) !== String(item.id)));
    setNotice(isPaused ? ui("Your ad is active again.") : ui("Your ad is paused and hidden from public listings."));
    window.setTimeout(() => setNotice(""), 3500);
  }

  async function renewAd(item) {
    if (!window.confirm(ui("Renew this ad for another 30 days?"))) return;
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const { data, error } = await supabase.from("listings")
      .update({ status: "active", expires_at: expiresAt })
      .eq("id", item.id).eq("user_id", user.id).eq("status", item.status).select().single();
    if (error) { setNotice(ui("Could not renew this ad.")); return; }
    const renewed = { ...data, emoji: categoryList.find(category => category.name === data.category)?.icon || "📦" };
    setMyAds(current => current.map(ad => String(ad.id) === String(item.id) ? renewed : ad));
    setListings(current => [renewed, ...current.filter(ad => String(ad.id) !== String(item.id))]);
    setNotice(ui("Your ad has been renewed for 30 days."));
    window.setTimeout(() => setNotice(""), 3500);
  }

  async function setAdStatus(item, status) {
    const label = status === "sold" ? "mark this ad as sold" : "relist this ad";
    if (!window.confirm(`${ui("Are you sure you want to")} ${ui(label)}?`)) return;

    const { data, error } = await supabase
      .from("listings")
      .update({ status, ...(status === "active" ? { expires_at: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString() } : {}) })
      .eq("id", item.id)
      .eq("user_id", user.id)
      .eq("status", item.status)
      .select()
      .single();

    if (error) {
      setNotice(ui("Could not update this ad."));
      window.setTimeout(() => setNotice(""), 4000);
      return;
    }

    const updatedAd = {
      ...data,
      emoji: categoryList.find((category) => category.name === data.category)?.icon || "📦"
    };
    setMyAds((current) => current.map((listing) =>
      String(listing.id) === String(item.id) ? updatedAd : listing
    ));
    setListings((current) => status === "active"
      ? [updatedAd, ...current.filter((listing) => String(listing.id) !== String(item.id))]
      : current.filter((listing) => String(listing.id) !== String(item.id))
    );
    setNotice(status === "sold" ? ui("Your ad is marked as sold.") : ui("Your ad is active again."));
    window.setTimeout(() => setNotice(""), 3500);
  }

  async function deleteAd(item) {
    if (!user?.id) return;
    const listingId = String(item.id);
    if (listingDeleteInFlightRef.current.has(listingId)) return;
    if (!window.confirm(ui("Delete") + " \"" + item.title + "\"? " + ui("This cannot be undone."))) return;
    if (listingDeleteInFlightRef.current.has(listingId)) return;
    listingDeleteInFlightRef.current.add(listingId);
    const ownerId = user.id;
    try {
      const { data: deletedListing, error } = await supabase.from("listings").delete()
        .eq("id", item.id).eq("user_id", ownerId)
        .select("id").maybeSingle();
      if (error || !deletedListing) {
        if (currentUserIdRef.current === ownerId) setNotice(ui("Could not delete this ad."));
        return;
      }

      // Delete only this listing's now-unreferenced owner-folder photos.
      // The Storage RLS guard is the final authority if another listing still
      // references a shared object or a reference appears during this scan.
      const removedPhotoPaths = getListingStoragePaths(item, ownerId);
      if (removedPhotoPaths.length) {
        const cleanupResult = await cleanupRemovedListingPhotos({
          supabase,
          listingId,
          updatedDetails: {},
          removedPaths: removedPhotoPaths
        });
        if (cleanupResult.error) {
          console.warn("Listing deleted, but some photo objects could not be cleaned up:", cleanupResult.error.message);
        }
      }

      if (currentUserIdRef.current !== ownerId) return;
      setListings((current) => current.filter((listing) => String(listing.id) !== listingId));
      setMyAds((current) => current.filter((listing) => String(listing.id) !== listingId));
      setNotice(ui("Your ad has been deleted."));
      window.setTimeout(() => setNotice(""), 3500);
    } catch {
      if (currentUserIdRef.current === ownerId) setNotice(ui("Could not delete this ad."));
    } finally {
      listingDeleteInFlightRef.current.delete(listingId);
    }
  }

  async function toggleFavorite(listing) {
    if (!user) { setShowAuth(true); return; }
    const id = String(listing.id);
    if (favoriteMutationsRef.current.has(id)) return;
    favoriteMutationsRef.current.add(id);
    try {
      const isSaved = favoriteIds.includes(id);
      if (isSaved) {
      const { error } = await supabase.from("favorites").delete().eq("user_id", user.id).eq("listing_id", listing.id);
      if (error) { setNotice(error.message || ui("Could not remove saved ad.")); return; }
      setFavoriteIds((current) => current.filter((value) => value !== id));
      setFavoriteListings((current) => current.filter((item) => String(item.id) !== id));
      setNotice(ui("Removed from saved ads."));
    } else {
      const { error } = await supabase.from("favorites").insert({ user_id: user.id, listing_id: listing.id });
      if (error) { setNotice(error.message || ui("Could not save this ad.")); return; }
      setFavoriteIds((current) => [...current, id]);
      if (listing.status === "active" && (!listing.expires_at || new Date(listing.expires_at).getTime() > Date.now())) {
        setFavoriteListings((current) => current.some((item) => String(item.id) === id) ? current : [listing, ...current]);
      }
      setNotice(ui("Saved to your favourites."));
      }
      window.setTimeout(() => setNotice(""), 2500);
    } finally {
      favoriteMutationsRef.current.delete(id);
    }
  }

  async function installGoMarket() {
    if (isAppInstalled) return;
    if (deferredInstallPrompt) {
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice?.outcome === "accepted") setDeferredInstallPrompt(null);
      return;
    }
    const message = language === "KA"
      ? "GoMarket-ის დასაყენებლად გახსენი ბრაუზერის მენიუ და აირჩიე Install app ან Add to Home Screen."
      : language === "RU"
        ? "Чтобы установить GoMarket, откройте меню браузера и выберите «Установить приложение» или «Добавить на главный экран»."
        : "To install GoMarket, open your browser menu and choose Install app or Add to Home Screen. On iPhone/iPad, use Share → Add to Home Screen.";
    setNotice(message);
  }

  return (
    <div className={`app-shell ${accessibilityText !== "normal" ? `gm-text-${accessibilityText}` : ""} ${accessibilityContrast ? "gm-high-contrast" : ""} ${accessibilityMotion ? "gm-reduced-motion" : ""}`}>
      <a className="skip-to-content" href="#main-content">{ui("Skip to main content")}</a>
      <header className="topbar">
        <a className="brand" href="/" aria-label={ui("GoMarket home")}><img className="brand-logo" src="/gomarket-logo.svg" alt="" width="144" height="31" fetchPriority="high" /></a>
        <form className="topbar-search" role="search" aria-label={ui("Quick search")} onSubmit={(event) => { event.preventDefault(); document.querySelector(".listings-section")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
          <span aria-hidden="true">⌕</span><input aria-label={ui("Search products in Georgia")} value={search} onChange={(event) => setSearch(event.target.value)} placeholder={language === "KA" ? "მოძებნე პროდუქტები საქართველოში" : language === "RU" ? "Поиск товаров в Грузии" : "Search products in Georgia"} />
          <button type="submit" aria-label={ui("Search")}>{t.searchButton}</button>
        </form>
        <div className="top-actions">
          <label className="city-label" htmlFor="header-city">{ui("City")}</label>
          <select id="header-city" className="city-select" aria-label={ui("City")} value={filterCity} onChange={(event) => { setFilterCity(event.target.value); document.querySelector(".listings-section")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
            <option value="All">{ui("All Georgia")}</option>
            {cities.map((city) => <option key={city} value={city}>{ui(city)}</option>)}
          </select>
          <label className="language-label" htmlFor="language">{ui("Language")}</label>
          <select id="language" className="language-select" aria-label={ui("Language")} value={language} onChange={(event) => setLanguage(event.target.value)}>
            <option value="EN">EN</option><option value="KA">ქართული</option><option value="RU">RU</option>
          </select>
          {!isAppInstalled && <button type="button" className="secondary-button install-app-button" onClick={installGoMarket} title={language === "KA" ? "დააინსტალირე GoMarket" : language === "RU" ? "Установить GoMarket" : "Install GoMarket"}>⬇ {language === "KA" ? "აპის დაყენება" : language === "RU" ? "Установить" : "Install app"}</button>}
          {user ? (
            <button className="secondary-button" onClick={async () => { await supabase.auth.signOut(); }}>
              {ui("Log out")}
            </button>
          ) : (
            <button className="secondary-button" onClick={() => setShowAuth(true)}>
              {ui("Log in / Sign up")}
            </button>
          )}
          {user && <button className="secondary-button" onClick={() => setSellerProfileId(user.id)}>{ui("My profile")}</button>}
          {user && <button className="secondary-button" onClick={openMyAds}>{ui("My Ads")}</button>}
          {user && isAdmin && <button className="secondary-button" onClick={() => setShowAdmin(true)}>{ui("Admin")}</button>}
          {user && <div className="notification-menu-wrap"><button className="secondary-button notification-button" onClick={() => setShowNotifications(value => !value)} aria-expanded={showNotifications}>♢ {ui("Notifications")}{notifications.length > 0 && <span className="unread-badge">{notifications.length > 99 ? "99+" : notifications.length}</span>}</button>{showNotifications && <div className="notification-popover"><div className="notification-popover-heading"><strong>{ui("Notifications")}</strong><div className="notification-heading-actions">{notifications.length > 0 && <button type="button" onClick={markAllNotificationsRead} disabled={isMarkingNotificationsRead}>{isMarkingNotificationsRead ? ui("Marking...") : ui("Mark all read")}</button>}<button type="button" onClick={requestNotificationPermission}>{notificationPermission === "granted" ? ui("Desktop alerts on") : ui("Enable desktop alerts")}</button><button type="button" className="notification-close" onClick={() => setShowNotifications(false)} aria-label={ui("Close")}>×</button></div></div>{notifications.length === 0 ? <p className="notification-empty">{ui("You are all caught up.")}</p> : notifications.map(item => <button type="button" className="notification-item" key={item.id} onClick={async () => { if (item.type === "message") { setActiveConversationId(item.conversation_id); setShowMessages(true); } else { await supabase.from("user_notifications").update({ read_at: new Date().toISOString() }).eq("id", item.id); setNotifications(current => current.filter(n => n.id !== item.id)); if (item.type === "listing_expiring") { await openMyAds(); } else if (item.listing_id) { const { data } = await supabase.from("listings").select("*").eq("id", item.listing_id).maybeSingle(); if (data) openListingDetails(data); } } setShowNotifications(false); }}><span className="notification-avatar">{item.senderAvatar ? <img src={item.senderAvatar} alt="" /> : "👤"}</span><span className="notification-copy"><strong>{item.senderName}</strong><small>{item.type === "message" ? (item.body || (item.audio_url ? ui("Voice message") : ui("Photo message"))) : ui(item.body)}</small>{item.type === "message" && <small>{ui("About")}: {item.listingTitle}</small>}</span><time>{formatTimeAgo(item.created_at, language)}</time></button>)}</div>}</div>}
          {user && <button className="secondary-button messages-button" onClick={() => { setActiveConversationId(null); setShowMessages(true); }}>{ui("Messages")}{unreadMessages > 0 && <span className="unread-badge">{unreadMessages > 99 ? "99+" : unreadMessages}</span>}</button>}
          <button className="primary-button header-post" onClick={openPostForm}>＋ {t.sell}</button>
        </div>
      </header>

      <main id="main-content" tabIndex={-1}>
        <section className="hero">
          <div className="hero-copy">
            <span className="eyebrow hero-kicker"><span className="kicker-dot"></span> {ui("YOUR GEORGIA MARKETPLACE")}</span>
            <h1>{t.heroTitle}<span className="hero-dot">.</span></h1>
            <p>{t.heroDescription}</p>
            <form className="search-panel" role="search" aria-label={ui("Search listings")} onSubmit={(event) => { event.preventDefault(); setSearch((current) => current.trim()); document.querySelector(".listings-section")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>
              <span className="search-icon" aria-hidden="true">⌕</span>
              <input aria-label={ui("Search listings")} type="search" value={search} onChange={(event) => setSearch(event.target.value)} placeholder={t.search} />
              {search && <button className="search-clear" type="button" onClick={() => setSearch("")} aria-label={ui("Clear search")}>×</button>}
              <span className="search-location">📍 {ui("Georgia")}</span>
              <button className="search-submit" type="submit">{ui("Search")} <span aria-hidden="true">→</span></button>
            </form>
            <div className="hero-actions">
              <button className="browse-button" type="button" onClick={() => { setSearch(""); setSelectedCategory("All"); setActiveCategoryTile("All"); setShowFavorites(false); setFilterCity("All"); setFilterCondition("All"); setFilterCurrency("All"); setDetailFilters({}); setMinPrice(""); setMaxPrice(""); setSortBy("newest"); document.querySelector(".listings-section")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>{t.browseAll}</button>
              <button className="hero-post-button" type="button" onClick={openPostForm}>＋ {t.postFreeAd}</button>
            </div>
            <div className="quick-searches"><span>{t.popular}</span>{["iPhone","Apartments","Cars","Jobs"].map((term) => <button key={term} onClick={() => { setSearch(term); document.querySelector(".listings-section")?.scrollIntoView({ behavior: "smooth", block: "start" }); }}>{ui(term)}</button>)}</div>
          </div>
          <div className="hero-photo-wrap"><img className="hero-photo" src="https://images.unsplash.com/photo-1441986300917-64674bd600d8?auto=format&fit=crop&w=1100&q=90" alt="A bright local shop with products ready to discover on GoMarket" fetchPriority="high" /></div>
        </section>
        <section className="trust-strip trust-strip-three" aria-label="GoMarket benefits">
          <div><span>✓</span><strong>{t.sellerTrust}</strong><small>{t.sellerTrustDesc}</small></div>
          <div><span>✉</span><strong>{t.safeMessaging}</strong><small>{t.safeMessagingDesc}</small></div>
          <div><span>＋</span><strong>{t.freePost}</strong><small>{t.freePostDesc}</small></div>
        </section>

        <section className="category-section">
          <div className="section-heading"><div><span className="eyebrow">{ui("EXPLORE")}</span><h2>{t.categories}</h2></div></div>
          <div className="category-grid">
            <button className={activeCategoryTile === "All" ? "category-tile active" : "category-tile"} onClick={() => navigateToCategory("All")}><span>🌐</span><b>{t.all}</b></button>
            {categoryTiles.map((category) => <button key={category.label.EN} className={activeCategoryTile === category.label.EN ? "category-tile active" : "category-tile"} onClick={() => navigateToCategory(category.category)}><span>{category.icon}</span><b>{category.label[language]}</b></button>)}
          </div>
          <nav className="seo-category-links" aria-label={ui("Browse categories")}>
            {categoryList.map(category => <a key={category.name} href={seoCategoryPath(category.name)} onClick={event => { event.preventDefault(); navigateToCategory(category.name); }}>{ui(category.name)}</a>)}
          </nav>
        </section>

        <section className="listings-section">
          <div className="section-heading listing-heading"><div><span className="eyebrow">{showFavorites ? ui("YOUR SAVED ADS") : ui("JUST LISTED")}</span><h2>{showFavorites ? ui("Saved listings") : t.featured}</h2></div><div className="listing-heading-actions"><span className="result-count">{displayedListings.length}{!showFavorites && totalListingCount > displayedListings.length ? ` / ${totalListingCount}` : ""} {ui("listings")}</span><button type="button" className="mobile-filter-jump" onClick={() => document.querySelector(".market-filter-bar")?.scrollIntoView({ behavior: "smooth", block: "center" })}>{ui("Filters")} <span aria-hidden="true">⌄</span></button></div></div>
          <div className="market-filter-bar">
            <label>{ui("Category")}<select value={selectedCategory} onChange={(event) => { setSelectedCategory(event.target.value); setDetailFilters({}); const matchingTile = categoryTiles.find((item) => item.category === event.target.value); setActiveCategoryTile(event.target.value === "All" ? "All" : matchingTile?.label.EN || ""); }}><option value="All">{ui("All categories")}</option>{categoryList.map((category) => <option key={category.name} value={category.name}>{ui(category.name)}</option>)}</select></label>
            <label>{ui("City")}<select value={filterCity} onChange={(event) => setFilterCity(event.target.value)}><option value="All">{ui("All Georgia")}</option>{cities.map((city) => <option key={city} value={city}>{ui(city)}</option>)}</select></label>
            <label>{ui("Condition")}<select value={filterCondition} onChange={(event) => setFilterCondition(event.target.value)}><option value="All">{ui("Any condition")}</option><option value="New">{ui("New")}</option><option value="Used">{ui("Used")}</option></select></label>
            <CategoryFilterFields category={selectedCategory} filters={detailFilters} onChange={(name, value) => setDetailFilters((current) => ({ ...current, [name]: value }))} ui={ui} />
            <label>{ui("Currency")}<select value={filterCurrency} onChange={(event) => { const nextCurrency = event.target.value; setFilterCurrency(nextCurrency); setMinPrice(""); setMaxPrice(""); if (nextCurrency === "All") setSortBy("newest"); }}><option value="All">{ui("All currencies")}</option><option value="GEL">GEL (₾)</option><option value="USD">USD ($)</option></select></label>
            <label>{ui("Min price")}<input type="number" min="0" value={minPrice} onChange={(event) => setMinPrice(event.target.value)} placeholder={ui("Any")} disabled={filterCurrency === "All"} /></label>
            <label>{ui("Max price")}<input type="number" min="0" value={maxPrice} onChange={(event) => setMaxPrice(event.target.value)} placeholder={ui("Any")} disabled={filterCurrency === "All"} /></label>
            <label>{ui("Sort by")}<select value={sortBy} onChange={(event) => setSortBy(event.target.value)}><option value="newest">{ui("Newest first")}</option><option value="price-low" disabled={filterCurrency === "All"}>{ui("Price: low to high")}</option><option value="price-high" disabled={filterCurrency === "All"}>{ui("Price: high to low")}</option></select></label>
            {filterCurrency === "All" && <p className="filter-hint" role="note">{priceFilterHint}</p>}
            <div className="saved-search-controls">
              <button type="button" className="save-search-button" disabled={!hasSearchCriteria(getCurrentSearchFilters())} onClick={saveCurrentSearch}>{ui("Save this search")}</button>
              {savedSearches.length > 0 && <>
                <select aria-label={ui("Saved searches")} value={selectedSavedSearchId} onChange={event => setSelectedSavedSearchId(event.target.value)}>
                  <option value="">{ui("Choose saved search")}</option>
                  {savedSearches.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
                <button type="button" className="saved-search-action" disabled={!selectedSavedSearchId} onClick={applySavedSearch}>{ui("Apply")}</button>
                <button type="button" className="saved-search-action danger" disabled={!selectedSavedSearchId} onClick={deleteSelectedSavedSearch}>{ui("Delete")}</button>
              </>}
            </div>
            <small className="saved-search-sync-status">{user ? ui("Saved searches sync across your devices.") : ui("Saved searches stay on this device until you sign in.")}</small>
            {showFavorites ? <button className="filter-reset" onClick={() => setShowFavorites(false)}>{ui("Show all listings")}</button> : <button className="filter-reset" onClick={() => { setSearch(""); setSelectedCategory("All"); setActiveCategoryTile("All"); setFilterCity("All"); setFilterCondition("All"); setFilterCurrency("All"); setDetailFilters({}); setMinPrice(""); setMaxPrice(""); setSortBy("newest"); }}>{ui("Reset filters")}</button>}
          </div>
          {(showFavorites ? loadingFavoriteListings : loadingListings) ? <div className="empty-state loading-state" role="status"><span>⏳</span><p>{ui("Loading listings…")}</p></div> : !showFavorites && listingLoadError && listings.length === 0 ? <div className="empty-state" role="alert"><span>⚠️</span><h3>{t.listingLoadError}</h3><button type="button" className="text-button" onClick={() => requestListingPage(0, false, listingRequestId.current)}>{t.retry}</button></div> : displayedListings.length === 0 ? <div className="empty-state"><span>🔎</span><h3>{!showFavorites && hasMoreListings ? ui("No matching listings on this page. Load more to continue searching.") : showFavorites ? ui("No saved listings yet.") : t.noResults}</h3><button className="text-button" onClick={() => { setSearch(""); setSelectedCategory("All"); setFilterCity("All"); setFilterCondition("All"); setFilterCurrency("All"); setDetailFilters({}); setMinPrice(""); setMaxPrice(""); setSortBy("newest"); setShowFavorites(false); }}>{t.all}</button></div> :
            <div className="listing-grid">{displayedListings.map((item) => <article className="listing-card" key={item.id}>
              <button className="listing-image" onClick={() => openListingDetails(item)} aria-label={`${ui("View")} ${item.title}`}>{item.photo_urls?.[0] ? <img className="listing-photo" src={item.photo_urls[0]} alt={item.title} /> : <span className="listing-emoji">{item.emoji}</span>}<span className="image-tag">{ui(item.condition || "Used")}</span>{featuredListingIds.includes(String(item.id)) && <span className="featured-listing-badge">★ {ui("Featured")}</span>}</button><button className={favoriteIds.includes(String(item.id)) ? "listing-favorite saved" : "listing-favorite"} onClick={() => toggleFavorite(item)} aria-label={favoriteIds.includes(String(item.id)) ? ui("Remove from favourites") : ui("Save to favourites")} title={ui("Save listing")}>{favoriteIds.includes(String(item.id)) ? "♥" : "♡"}</button>
              <div className="listing-info"><span className="listing-category">{ui(item.category)}</span><h3>{item.title}</h3>{item.category === "Jobs" && <p className="category-card-meta">{item.details?.companyName || ui("Employer")} · {item.details?.employmentType ? ui(item.details.employmentType) : ui("Full-time")} · {item.details?.workMode ? ui(item.details.workMode) : ui("On-site")}</p>}{item.category === "Real Estate" && <p className="category-card-meta">{item.details?.listingType ? ui(item.details.listingType) : ui("For sale")} · {item.details?.propertyType ? ui(item.details.propertyType) : ui("Property")}{item.details?.areaSqm ? " · " + item.details.areaSqm + " m²" : ""}{item.details?.bedrooms ? " · " + item.details.bedrooms + " bed" : ""}</p>}{["Vehicles", "Electronics", "Home & Garden", "Fashion", "Sports", "Services"].includes(item.category) && <p className="category-card-meta">{[item.details?.subcategory, item.details?.make || item.details?.brand, item.details?.model, item.details?.year].filter(Boolean).map(value => ui(String(value))).join(" · ")}</p>}<div className="listing-price">{item.category === "Jobs" ? formatJobSalary(item.details, ui) : formatListingPrice(item.price, item.currency)} {item.suffix && <small>{item.suffix}</small>}</div>{sellerTrust[item.user_id] && (sellerTrust[item.user_id].emailVerified || sellerTrust[item.user_id].phoneVerified || sellerTrust[item.user_id].reviewCount > 0 || sellerTrust[item.user_id].createdAt) && <button type="button" className="listing-seller-trust" onClick={() => setSellerProfileId(item.user_id)} aria-label={ui("View seller reputation")}><span className="listing-seller-trust-name">{ui("Seller reputation")}</span>{sellerTrust[item.user_id].emailVerified && <span className="verification-badge">✓ {ui("Email verified")}</span>}{sellerTrust[item.user_id].phoneVerified && <span className="verification-badge">✓ {ui("Phone verified")}</span>}{sellerTrust[item.user_id].reviewCount > 0 && <span className="listing-rating">★ {sellerTrust[item.user_id].averageRating.toFixed(1)} <small>({sellerTrust[item.user_id].reviewCount})</small></span>}<span className="seller-tenure-chip">{formatSellerTenure(sellerTrust[item.user_id].createdAt, language)}</span></button>}<div className="listing-bottom"><span>📍 {item.city}</span><span className="listing-time">{formatTimeAgo(item.created_at, language)}</span><button className="details-button" onClick={() => openListingDetails(item)}>{t.view} ↗</button></div></div>
            </article>)}</div>
          }
          {!showFavorites && listingLoadError && listings.length > 0 && <div className="empty-state" role="alert"><p>{t.listingLoadError}</p><button type="button" className="text-button" onClick={loadMoreListings}>{t.retry}</button></div>}
          {!showFavorites && hasMoreListings && <div className="listing-pagination"><button type="button" className="filter-reset" onClick={loadMoreListings} disabled={loadingMoreListings || loadingListings}>{loadingMoreListings ? ui("Loading…") : ui("Load more listings")}</button><span className="result-count">{listings.length} / {totalListingCount}</span></div>}
        </section>
        <section className="sell-banner"><div><span className="eyebrow">{ui("YOUR NEXT CUSTOMER IS HERE")}</span><h2>{ui("Have something to sell?")}</h2><p>{ui("Reach people across Georgia. Posting your first ad is simple.")}</p></div><button className="light-button" onClick={openPostForm}>＋ {t.sell}</button></section>
      </main>

      <nav className="mobile-bottom-nav" aria-label={ui("Main navigation")}>
        <button type="button" aria-label={ui("Home")} aria-pressed={!showFavorites && !showMyAds && !showMessages} onClick={() => { setShowMessages(false); setShowFavorites(false); setShowMyAds(false); setSelectedCategory("All"); setActiveCategoryTile("All"); setSearch(""); window.scrollTo({ top: 0, behavior: "smooth" }); }}>
          <span aria-hidden="true">⌂</span><small>{ui("Home")}</small>
        </button>
        <button type="button" aria-label={ui("Saved")} aria-pressed={showFavorites} onClick={() => { setShowMessages(false); setShowMyAds(false); setShowFavorites(true); setSelectedCategory("All"); setActiveCategoryTile("All"); window.setTimeout(() => document.querySelector(".listings-section")?.scrollIntoView({ behavior: "smooth", block: "start" }), 0); }}>
          <span aria-hidden="true">♡</span><small>{ui("Saved")}</small>{favoriteIds.length > 0 && <i>{favoriteIds.length > 99 ? "99+" : favoriteIds.length}</i>}
        </button>
        <button type="button" className="mobile-nav-sell" aria-label={ui("Sell")} onClick={() => { setShowMessages(false); setShowMyAds(false); setShowFavorites(false); openPostForm(); }}>
          <span aria-hidden="true">＋</span><small>{ui("Sell")}</small>
        </button>
        <button type="button" aria-label={ui("Messages")} aria-pressed={showMessages} onClick={() => { if (!user) { setShowAuth(true); return; } setShowMyAds(false); setShowFavorites(false); setActiveConversationId(null); setShowMessages(true); }}>
          <span aria-hidden="true">▤</span><small>{ui("Messages")}</small>{unreadMessages > 0 && <i>{unreadMessages > 99 ? "99+" : unreadMessages}</i>}
        </button>
        <button type="button" aria-label={ui("Account")} aria-pressed={showMyAds} onClick={() => { if (!user) { setShowAuth(true); return; } setShowMessages(false); setShowFavorites(false); openMyAds(); }}>
          <span aria-hidden="true">◉</span><small>{ui("Account")}</small>
        </button>
      </nav>

      <footer className="footer"><a className="brand footer-brand" href="#"><span className="brand-mark"><svg className="brand-symbol" viewBox="0 0 40 40" aria-hidden="true"><path d="M30.5 16.2A11.5 11.5 0 0 0 10 12.4L7.8 15" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M7.8 9.7V15h5.4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M9.5 23.8A11.5 11.5 0 0 0 30 27.6l2.2-2.6" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M32.2 30.3V25h-5.4" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round"/><path d="M18 21.5l3.2-3.2 2.2 2.2 4-4" fill="none" stroke="#B8F2C8" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/></svg></span><span>Go<span className="brand-accent">Market</span></span></a><p>{t.footer}</p><div className="footer-service-links"><a className="footer-support-link" href="/support"><span className="footer-service-icon" aria-hidden="true">ⓘ</span>{ui("Public support")}</a><button type="button" className="footer-support-link" onClick={() => setShowHelp(true)}><span className="footer-service-icon" aria-hidden="true">ⓘ</span>{ui("Help center")}</button><button type="button" className="footer-support-link" onClick={() => { if (!user) { setShowAuth(true); setNotice(ui("Please sign in to contact customer care.")); window.setTimeout(() => setNotice(""), 3500); return; } setShowSupport(true); }}><span className="footer-service-icon" aria-hidden="true">🎧</span>{ui("Customer care")}</button><a className="footer-support-link" href="mailto:gomarket.ge@gmail.com"><span className="footer-service-icon" aria-hidden="true">✉</span>{ui("Contact us")}</a></div><span>© {new Date().getFullYear()} GoMarket</span></footer>

      {showAuth && (
        <div className="modal-backdrop welcome-auth-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !passwordRecovery) { try { sessionStorage.setItem("gomarket-welcome-dismissed", "true"); } catch {} setShowAuth(false); } }}>
          <section ref={authDialogRef} tabIndex={-1} className="modal welcome-auth-modal" role="dialog" aria-modal="true" aria-label={ui("Account")}>
            <button className="close-button welcome-auth-close" onClick={() => { if (!passwordRecovery) { try { sessionStorage.setItem("gomarket-welcome-dismissed", "true"); } catch {} } setShowAuth(false); }} aria-label={ui("Continue as guest")}>×</button>
            {!passwordRecovery && <div className="welcome-auth-intro"><span className="welcome-auth-mark">G</span><span className="eyebrow">{ui("WELCOME TO GOMARKET")}</span><h2>{ui("Find it. Buy it. Sell it.")}</h2><p>{ui("Create a free account to message sellers, save favourites and post your own ads.")}</p></div>}
            <Auth language={language} recoveryMode={passwordRecovery} onLogin={() => { setPasswordRecovery(false); setShowAuth(false); }} />
            {!passwordRecovery && <button type="button" className="welcome-guest-button" onClick={() => { try { sessionStorage.setItem("gomarket-welcome-dismissed", "true"); } catch {} setShowAuth(false); }}>{ui("Continue as guest")}</button>}
          </section>
        </div>
      )}

      {notice && <div className="toast" role="status">✓ {notice}</div>}

      {showMyAds && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowMyAds(false); }}><section ref={myAdsDialogRef} tabIndex={-1} className="modal my-ads-modal" role="dialog" aria-modal="true" aria-labelledby="my-ads-title"><div className="modal-heading"><div><span className="eyebrow">{ui("SELLER CENTER")}</span><h2 id="my-ads-title">{ui("My Ads")}</h2></div><button className="close-button" onClick={() => setShowMyAds(false)} aria-label={ui("Close")}>×</button></div><div className="seller-stats-grid"><article className="seller-stat-card"><span>🟢</span><strong>{sellerStats.active}</strong><small>{ui("Active ads")}</small></article><article className="seller-stat-card"><span>🤝</span><strong>{sellerStats.sold}</strong><small>{ui("Items sold")}</small></article><article className="seller-stat-card"><span>💬</span><strong>{sellerStats.conversations}</strong><small>{ui("Buyer conversations")}</small></article><article className="seller-stat-card"><span>✉️</span><strong>{sellerStats.messages}</strong><small>{ui("Messages received")}</small></article><article className="seller-stat-card"><span>👁️</span><strong>{sellerStats.views}</strong><small>{ui("Total listing views")}</small></article><article className="seller-stat-card"><span>👥</span><strong>{sellerFollowers}</strong><small>{ui("Followers")}</small></article></div><section className="seller-performance-panel"><div className="seller-performance-heading"><div><h3>{ui("Listing performance")}</h3><p>{ui("Your most viewed ads")}</p></div><span>{ui("Top 3")}</span></div>{myAds.length === 0 ? <p className="seller-performance-empty">{ui("Your listing performance will appear here after you post an ad.")}</p> : [...myAds].sort((left, right) => (right.viewCount || 0) - (left.viewCount || 0)).slice(0, 3).map((item, index, rows) => <div className="seller-performance-row" key={item.id}><div className="seller-performance-meta"><strong>{index + 1}. {item.title}</strong><span>👁 {item.viewCount || 0}</span></div><div className="seller-performance-track"><span style={{ width: `${Math.max(2, (item.viewCount || 0) / Math.max(1, rows[0].viewCount || 0) * 100)}%` }} /></div><small>{item.category} · {item.city} · {ui(item.status === "sold" ? "Sold" : item.status === "active" ? "Active" : "Other status")}</small></div>)}</section>{LISTING_PROMOTIONS_ENABLED && <SellerPromotions user={user} listings={myAds} language={language} isAdmin={isAdmin} onOpenListing={openListingDetails} onOpenSellerProfile={setSellerProfileId} />}
        {SERVICE_PAYMENTS_ENABLED && <section className="seller-payment-history seller-performance-panel" aria-labelledby="seller-payment-history-title">
          <div className="seller-performance-heading">
            <div>
              <h3 id="seller-payment-history-title">{language === "KA" ? "გადახდების ისტორია" : language === "RU" ? "История платежей" : "Payment history"}</h3>
              <p>{language === "KA" ? "GoMarket-ის ფასიანი სერვისების შეკვეთები" : language === "RU" ? "Заказы платных услуг GoMarket" : "Orders for GoMarket paid services"}</p>
            </div>
            <span>{language === "KA" ? "ბანკის გადახდები" : language === "RU" ? "Банковские платежи" : "Bank payments"}</span>
          </div>
          {servicePaymentsLoading ? <p className="seller-performance-empty">{language === "KA" ? "იტვირთება…" : language === "RU" ? "Загрузка…" : "Loading payment history…"}</p>
            : servicePaymentsAvailable === false ? <p className="seller-performance-empty">{language === "KA" ? "ფასიანი სერვისები ჯერ არ არის ხელმისაწვდომი. არსებული უფასო განცხადებები უცვლელი რჩება." : language === "RU" ? "Платные услуги пока недоступны. Бесплатные объявления продолжают работать как обычно." : "Paid services are not available yet. Your existing free listings continue to work as usual."}</p>
            : servicePaymentOrders.length === 0 ? <p className="seller-performance-empty">{language === "KA" ? "გადახდების ისტორია აქ გამოჩნდება, როცა ფასიანი სერვისები ამოქმედდება." : language === "RU" ? "История появится здесь, когда платные услуги будут запущены." : "Your payment history will appear here when paid services launch."}</p>
            : <div className="seller-payment-history-list">{servicePaymentOrders.map((order) => {
              const statusLabels = {
                pending: language === "KA" ? "მოლოდინში" : language === "RU" ? "Ожидает" : "Pending",
                succeeded: language === "KA" ? "წარმატებული" : language === "RU" ? "Успешно" : "Paid",
                failed: language === "KA" ? "ვერ შესრულდა" : language === "RU" ? "Не удалось" : "Failed",
                expired: language === "KA" ? "ვადა გავიდა" : language === "RU" ? "Истёк" : "Expired",
                cancelled: language === "KA" ? "გაუქმებული" : language === "RU" ? "Отменён" : "Cancelled",
                refunded: language === "KA" ? "დაბრუნებული" : language === "RU" ? "Возвращён" : "Refunded",
                partially_refunded: language === "KA" ? "ნაწილობრივ დაბრუნებული" : language === "RU" ? "Частичный возврат" : "Partially refunded"
              };
              const serviceName = order.service_code === "featured_7_days"
                ? (language === "KA" ? "განცხადების გამორჩეულად ჩვენება · 7 დღე" : language === "RU" ? "Выделение объявления · 7 дней" : "Featured listing · 7 days")
                : order.service_code;
              const statusGuidance = {
                pending: language === "KA" ? "ბანკის დადასტურებას ველოდებით. არ გადაიხადოთ ხელახლა, სანამ ეს შეკვეთა მოლოდინშია. თუ დიდხანს არ შეიცვალა, დაუკავშირდით მხარდაჭერას." : language === "RU" ? "Ожидаем подтверждение банка. Не оплачивайте повторно, пока заказ ожидает подтверждения. Если статус долго не меняется, обратитесь в поддержку." : "Waiting for the bank to confirm. Do not pay again while this order is pending. If it stays this way, contact support.",
                succeeded: language === "KA" ? "გადახდა დადასტურებულია. გამორჩეული განთავსება ჯერ არ აქტიურდება — მხარდაჭერას დაუკავშირდით სერვისის ამოქმედებამდე." : language === "RU" ? "Платёж подтверждён. Выделение объявления пока не активируется — обратитесь в поддержку до запуска услуги." : "Payment verified. Featured placement is not activated yet; contact support before expecting the promotion.",
                failed: language === "KA" ? "ბანკმა გადახდა წარუმატებლად დაადასტურა. შეგიძლიათ მოგვიანებით ხელახლა სცადოთ." : language === "RU" ? "Банк подтвердил неудачную оплату. Вы можете попробовать ещё раз." : "The bank confirmed that the payment failed. You can try again.",
                expired: language === "KA" ? "გადახდის სესიის ვადა ამოიწურა. ახალი გადახდის დაწყება შეგიძლიათ." : language === "RU" ? "Срок платёжной сессии истёк. Можно начать новую оплату." : "The bank payment session expired. You can start a new checkout.",
                cancelled: language === "KA" ? "შეკვეთა გაუქმებულია. თუ თანხა ჩამოგეჭრათ, დაუკავშირდით მხარდაჭერას." : language === "RU" ? "Заказ отменён. Если деньги списаны, обратитесь в поддержку." : "This order was cancelled. Contact support if your account was charged.",
                refunded: language === "KA" ? "ბანკმა თანხის დაბრუნება დაადასტურა. თუ თანხა ანგარიშზე არ აისახა, დაუკავშირდით ბანკს ან მხარდაჭერას." : language === "RU" ? "Банк подтвердил возврат. Если деньги не поступили, свяжитесь с банком или поддержкой." : "The bank confirmed a refund. If it has not appeared in your account, contact your bank or GoMarket support.",
                partially_refunded: language === "KA" ? "ბანკმა ნაწილობრივი დაბრუნება დაადასტურა. დაბრუნებული თანხის დეტალებისთვის დაუკავშირდით მხარდაჭერას." : language === "RU" ? "Банк подтвердил частичный возврат. Для уточнения суммы обратитесь в поддержку." : "The bank confirmed a partial refund. Contact support for the refund amount and details."
              };
              const locale = language === "KA" ? "ka-GE" : language === "RU" ? "ru-RU" : "en-GB";
              return <article className="seller-payment-history-row" key={order.id}>
                <div className="seller-payment-history-main">
                  <strong>{serviceName}</strong>
                  <small>{(language === "KA" ? "შეკვეთა: " : language === "RU" ? "Создано: " : "Created: ")}{new Date(order.created_at).toLocaleString(locale)}</small>
                  {order.paid_at && <small>{(language === "KA" ? "გადახდილია: " : language === "RU" ? "Оплачено: " : "Paid: ")}{new Date(order.paid_at).toLocaleString(locale)}</small>}
                  <p className="seller-payment-guidance">{statusGuidance[order.status] || (language === "KA" ? "დახმარებისთვის დაუკავშირდით მხარდაჭერას." : language === "RU" ? "Для помощи обратитесь в поддержку." : "Contact support if you need help with this order.")}</p>
                </div>
                <div className="seller-payment-history-meta">
                  <strong>{Number(order.amount).toFixed(2)} {order.currency}</strong>
                  <span className={`service-payment-status status-${order.status}`}>{statusLabels[order.status] || order.status}</span>
                </div>
              </article>;
            })}</div>}
        </section>}
        <section className="seller-performance-panel"><div className="seller-performance-heading"><div><h3>{ui("Listing performance")}</h3><p>{ui("Your most viewed ads")}</p></div><span>{ui("Top 3")}</span></div>{myAds.length === 0 ? <p className="seller-performance-empty">{ui("Your listing performance will appear here after you post an ad.")}</p> : [...myAds].sort((left, right) => (right.viewCount || 0) - (left.viewCount || 0)).slice(0, 3).map((item, index, rows) => <div className="seller-performance-row" key={item.id}><div className="seller-performance-meta"><strong>{index + 1}. {item.title}</strong><span>👁 {item.viewCount || 0}</span></div><div className="seller-performance-track"><span style={{ width: `${Math.max(2, (item.viewCount || 0) / Math.max(1, rows[0].viewCount || 0) * 100)}%` }} /></div><small>{item.category} · {item.city} · {ui(item.status === "sold" ? "Sold" : item.status === "active" ? "Active" : "Other status")}</small></div>)}</section>{myAds.length === 0 ? <div className="empty-state"><span>📦</span><h3>{ui("You haven’t posted any ads yet.")}</h3><button className="primary-button" onClick={() => { setShowMyAds(false); openPostForm(); }}>{ui("Post your first ad")}</button></div> : <div className="my-ads-list">{myAds.map((item) => (
          <MyAdRow
            key={item.id}
            item={item}
            language={language}
            ui={ui}
            onRenew={renewAd}
            onPause={toggleAdPause}
            onReactivate={toggleAdPause}
            onSold={(ad) => setAdStatus(ad, "sold")}
            onRelist={(ad) => setAdStatus(ad, "active")}
            onEdit={startEditingAd}
            onDelete={deleteAd}
          />
        ))}</div>}</section></div>}

      {showForm && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowForm(false); }}><section ref={formDialogRef} tabIndex={-1} className="modal" role="dialog" aria-modal="true" aria-labelledby="form-title"><div className="modal-heading"><div><span className="eyebrow">{ui("SELL ON GOMARKET")}</span><h2 id="form-title">{editingListing ? ui("Edit your ad") : t.postTitle}</h2></div><button className="close-button" onClick={() => { setShowForm(false); setEditingListing(null); setSelectedPhotos([]); }} aria-label={ui("Close")}>×</button></div><form onSubmit={publishListing}>
        <div className="listing-form-section"><div className="listing-form-step"><span>01</span><div><h3>{ui("Basic information")}</h3><p>{ui("Start with a clear title, price and location.")}</p></div></div><label>{t.title}<input name="title" value={form.title} onChange={updateForm} required maxLength="80" placeholder={ui(form.category === "Real Estate" ? "e.g. 2-bedroom apartment near the Boulevard" : form.category === "Jobs" ? "e.g. Customer Support Specialist" : "e.g. Samsung Galaxy S24")} /></label>
        <div className="form-row">{form.category !== "Jobs" && <><label>{t.price}<input name="price" type="number" min="0.01" step="0.01" value={form.price} onChange={updateForm} required placeholder="0" /></label><label>{ui("Currency")}<select name="currency" value={form.currency || "GEL"} onChange={updateForm}><option value="GEL">GEL (₾)</option><option value="USD">USD ($)</option></select></label></>}<label>{t.city}<select name="city" value={form.city} onChange={updateForm}>{cities.map((city) => <option key={city} value={city}>{ui(city)}</option>)}</select></label></div>
        <div className="form-row"><label>{t.category}<select name="category" value={form.category} onChange={(event) => { updateForm(event); setCategoryDetails({}); }}>{categoryList.map((category) => <option key={category.name} value={category.name}>{ui(category.name)}</option>)}</select></label>{form.category !== "Jobs" && <label>{t.condition}<select name="condition" value={form.condition} onChange={updateForm}><option value="Used">{t.used}</option><option value="New">{t.new}</option></select></label>}</div></div><div className="listing-form-section"><div className="listing-form-step"><span>02</span><div><h3>{ui("Category details")}</h3><p>{ui("Choose the details that help buyers understand what you are offering.")}</p></div></div>
        {form.category === "Jobs" && <div className="category-fields"><h3>{ui("Job vacancy details")}</h3>
          <label>{ui("Company / employer name")}<input name="companyName" value={categoryDetails.companyName || ""} onChange={updateCategoryDetails} required placeholder={ui("Company name")} /></label><label className="employer-confirm"><input type="checkbox" required checked={categoryDetails.employerConfirmed === "yes"} onChange={(event) => setCategoryDetails((current) => ({ ...current, employerConfirmed: event.target.checked ? "yes" : "" }))} /> {ui("I am the employer or authorized to publish this vacancy on the employer’s behalf.")}</label>
          <div className="form-row"><label>{ui("Employment type")}<select name="employmentType" value={categoryDetails.employmentType || "Full-time"} onChange={updateCategoryDetails}><option value="Full-time">{ui("Full-time")}</option><option value="Part-time">{ui("Part-time")}</option><option value="Contract">{ui("Contract")}</option><option value="Internship">{ui("Internship")}</option><option value="Temporary">{ui("Temporary")}</option></select></label><label>{ui("Work arrangement")}<select name="workMode" value={categoryDetails.workMode || "On-site"} onChange={updateCategoryDetails}><option value="On-site">{ui("On-site")}</option><option value="Remote">{ui("Remote")}</option><option value="Hybrid">{ui("Hybrid")}</option></select></label></div>
          <div className="form-row"><label>{ui("Salary currency")}<select name="salaryCurrency" value={categoryDetails.salaryCurrency || "GEL"} onChange={updateCategoryDetails}><option value="GEL">GEL (₾)</option><option value="USD">USD ($)</option></select></label><label>{ui("Minimum salary")}<input name="salaryMin" type="number" min="0" value={categoryDetails.salaryMin || ""} onChange={updateCategoryDetails} placeholder="e.g. 1000" /></label><label>{ui("Maximum salary")}<input name="salaryMax" type="number" min="0" value={categoryDetails.salaryMax || ""} onChange={updateCategoryDetails} placeholder="e.g. 2000" /></label></div>
          <div className="form-row"><label>{ui("Salary period")}<select name="salaryPeriod" value={categoryDetails.salaryPeriod || "Monthly"} onChange={updateCategoryDetails}><option value="Hourly">{ui("Hourly")}</option><option value="Daily">{ui("Daily")}</option><option value="Weekly">{ui("Weekly")}</option><option value="Monthly">{ui("Monthly")}</option><option value="Yearly">{ui("Yearly")}</option><option value="Negotiable">{ui("Negotiable")}</option></select></label><label>{ui("Experience")}<select name="experience" value={categoryDetails.experience || "No experience"} onChange={updateCategoryDetails}><option value="No experience">{ui("No experience")}</option><option value="1–3 years">{ui("1–3 years")}</option><option value="3–5 years">{ui("3–5 years")}</option><option value="5+ years">{ui("5+ years")}</option></select></label></div>
          <div className="form-row"><label>{ui("Schedule")}<select name="workSchedule" value={categoryDetails.workSchedule || "Day shift"} onChange={updateCategoryDetails}><option value="Day shift">{ui("Day shift")}</option><option value="Night shift">{ui("Night shift")}</option><option value="Flexible">{ui("Flexible")}</option><option value="Rotating shifts">{ui("Rotating shifts")}</option></select></label><label>{ui("Contact phone")}<input name="contactPhone" type="tel" value={categoryDetails.contactPhone || ""} onChange={updateCategoryDetails} placeholder="+995..." /></label></div>
          <label>{ui("Contact email")}<input name="contactEmail" type="email" value={categoryDetails.contactEmail || ""} onChange={updateCategoryDetails} placeholder="jobs@example.com" /></label>
          <label>{ui("Requirements / skills")}<textarea name="requirements" value={categoryDetails.requirements || ""} onChange={updateCategoryDetails} rows="2" placeholder={ui("Skills, languages, qualifications...")} /></label>
        </div>}
        {form.category === "Real Estate" && <div className="category-fields"><h3>{ui("Property details")}</h3>
          <div className="form-row"><label>{ui("Offer type")}<select name="listingType" value={categoryDetails.listingType || "For sale"} onChange={updateCategoryDetails}><option value="For sale">{ui("For sale")}</option><option value="For rent">{ui("For rent")}</option></select></label><label>{ui("Property type")}<select name="propertyType" value={categoryDetails.propertyType || "Apartment"} onChange={updateCategoryDetails}><option value="Apartment">{ui("Apartment")}</option><option value="House">{ui("House")}</option><option value="Land">{ui("Land")}</option><option value="Commercial">{ui("Commercial")}</option><option value="Office">{ui("Office")}</option><option value="Hotel">{ui("Hotel")}</option></select></label></div>
          {categoryDetails.listingType === "For rent" && <label>{ui("Rental period")}<select name="rentalPeriod" value={categoryDetails.rentalPeriod || "Monthly"} onChange={updateCategoryDetails}><option value="Daily">{ui("Daily")}</option><option value="Monthly">{ui("Monthly")}</option><option value="Yearly">{ui("Yearly")}</option></select></label>}
          <div className="form-row"><label>{ui("Area (m²)")}<input name="areaSqm" type="number" min="0" value={categoryDetails.areaSqm || ""} onChange={updateCategoryDetails} placeholder="e.g. 65" /></label><label>{ui("Bedrooms")}<select name="bedrooms" value={categoryDetails.bedrooms || "1"} onChange={updateCategoryDetails}><option value="Studio">{ui("Studio")}</option><option>1</option><option>2</option><option>3</option><option>4+</option></select></label></div>
          <div className="form-row"><label>{ui("Bathrooms")}<input name="bathrooms" type="number" min="0" value={categoryDetails.bathrooms || ""} onChange={updateCategoryDetails} /></label><label>{ui("Floor")}<input name="floor" type="number" min="0" value={categoryDetails.floor || ""} onChange={updateCategoryDetails} /></label></div>
          <div className="form-row"><label>{ui("Total floors in building")}<input name="totalFloors" type="number" min="1" value={categoryDetails.totalFloors || ""} onChange={updateCategoryDetails} /></label><label>{ui("Furnishing")}<select name="furnishing" value={categoryDetails.furnishing || "Furnished"} onChange={updateCategoryDetails}><option value="Furnished">{ui("Furnished")}</option><option value="Unfurnished">{ui("Unfurnished")}</option><option value="Partly furnished">{ui("Partly furnished")}</option></select></label></div>
          <div className="form-row"><label>{ui("District / neighbourhood")}<input name="district" value={categoryDetails.district || ""} onChange={updateCategoryDetails} placeholder={ui("e.g. Old Boulevard")} /></label><label>{ui("Street / address")}<input name="address" value={categoryDetails.address || ""} onChange={updateCategoryDetails} placeholder={ui("Street or nearby landmark")} /></label></div>
          <label>{ui("Features")}<textarea name="amenities" value={categoryDetails.amenities || ""} onChange={updateCategoryDetails} rows="2" placeholder={ui("Balcony, parking, elevator, heating...")} /></label>
        </div>}
        {categorySpecificFields[form.category] && <div className="category-fields"><h3>{ui("Specific product details")}</h3><p className="category-fields-hint">{ui("Add accurate details so buyers can find and compare your listing.")}</p><div className="form-row"><label>{ui("Subcategory")}<select name="subcategory" value={categoryDetails.subcategory || ""} onChange={updateCategoryDetails} required><option value="">{ui("Choose a subcategory")}</option>{categorySpecificFields[form.category].find(field => field.name === "itemType" || field.name === "vehicleType")?.options?.map(option => <option key={option} value={option}>{ui(option)}</option>)}</select></label></div><div className="form-row category-specific-grid">{categorySpecificFields[form.category].filter(field => field.name !== "itemType" && field.name !== "vehicleType").map(field => <label key={field.name}>{ui(field.label)}{field.options ? <select name={field.name} value={categoryDetails[field.name] || ""} onChange={updateCategoryDetails}><option value="">{ui("Select")}</option>{field.options.map(option => <option key={option} value={option}>{ui(option)}</option>)}</select> : <input name={field.name} type={field.type || "text"} value={categoryDetails[field.name] || ""} onChange={updateCategoryDetails} placeholder={ui(field.placeholder || "")} required={Boolean(field.required)} min={field.type === "number" ? "0" : undefined} />}</label>)}</div></div>}
        </div><div className="listing-form-section"><div className="listing-form-step"><span>03</span><div><h3>{ui("Description and photos")}</h3><p>{ui("Add useful details and clear photos. You can upload up to five images.")}</p></div></div><label>{t.description}<textarea name="description" value={form.description} onChange={updateForm} rows="3" maxLength="500" placeholder={form.category === "Jobs" ? ui("Describe the role and responsibilities...") : form.category === "Real Estate" ? ui("Describe the property...") : ui("Tell buyers about your item...")} /></label>
        <label className="listing-photo-label">{ui("Photos (up to 5, max 5 MB each)")}
          <span className="photo-upload-guidance">{ui("Use bright, genuine photos. Show the full item or property and avoid screenshots or watermarks.")}</span><input className="listing-photo-input" type="file" accept="image/jpeg,image/png,image/webp" multiple onChange={(event) => {
            const files = Array.from(event.target.files || []);
            const valid = files.filter((file) => ["image/jpeg", "image/png", "image/webp"].includes(file.type) && file.size <= 5 * 1024 * 1024);
            if (valid.length !== files.length) setNotice(ui("Only JPG, PNG or WebP photos up to 5 MB are allowed."));
            const slots = Math.max(0, 5 - (editingListing ? remainingEditPhotos.length : 0) - selectedPhotos.length);
            const seenPhotoKeys = new Set(selectedPhotos.map((file) => `${file.name}:${file.size}:${file.lastModified}:${file.type}`));
            const additionalPhotos = valid.filter((file) => {
              const key = `${file.name}:${file.size}:${file.lastModified}:${file.type}`;
              if (seenPhotoKeys.has(key)) return false;
              seenPhotoKeys.add(key);
              return true;
            });
            setSelectedPhotos((current) => [...current, ...additionalPhotos.slice(0, slots)]);
            event.target.value = "";
            if (additionalPhotos.length > slots) setNotice(ui("Only {count} additional photo(s) fit this listing.").replace("{count}", String(slots)));
          }} />
          <span className="selected-photo-list">{selectedPhotos.length ? `${selectedPhotos.length} ${ui("new photo(s) selected")}` : remainingEditPhotos.length ? `${remainingEditPhotos.length} ${ui("existing photo(s) will be kept.")}` : ui("Add clear, genuine photos of the item. Listings with photos get more attention.")}</span>
          <div className="photo-preview-grid">{remainingEditPhotos.map((url, index) => <div className="photo-preview" key={url}><img src={url} alt={`Existing listing photo ${index + 1}`} /><span>{index === 0 ? ui("Cover photo") : ui("Saved")}</span><button type="button" className="photo-remove-button" onClick={() => setRemainingEditPhotos((current) => current.filter((photo) => photo !== url))} aria-label={ui("Remove existing photo")}>×</button><div className="photo-preview-order"><button type="button" onClick={() => moveRemainingPhoto(index, -1)} disabled={index === 0} aria-label={ui("Move photo left")} title={ui("Move photo left")}>‹</button><button type="button" onClick={() => moveRemainingPhoto(index, 1)} disabled={index === remainingEditPhotos.length - 1} aria-label={ui("Move photo right")} title={ui("Move photo right")}>›</button></div></div>)}{photoPreviews.map((url, index) => <div className="photo-preview" key={url} data-photo-name={selectedPhotos[index]?.name || ""}><img src={url} alt={`Selected photo ${index + 1}`} /><button type="button" onClick={() => setSelectedPhotos((current) => current.filter((_, photoIndex) => photoIndex !== index))} aria-label={ui("Remove selected photo")}>×</button><div className="photo-preview-order"><button type="button" onClick={() => moveSelectedPhoto(index, -1)} disabled={index === 0} aria-label={ui("Move photo left")} title={ui("Move photo left")}>‹</button><button type="button" onClick={() => moveSelectedPhoto(index, 1)} disabled={index === photoPreviews.length - 1} aria-label={ui("Move photo right")} title={ui("Move photo right")}>›</button></div></div>)}</div>
        </label>
        </div><div className="modal-actions">{!editingListing && <button type="button" className="secondary-button" onClick={saveListingDraft}>{ui("Save draft")}</button>}{!editingListing && hasListingDraft && <button type="button" className="secondary-button" onClick={discardListingDraft}>{ui("Discard draft")}</button>}<button type="button" className="secondary-button" onClick={() => { setShowForm(false); setEditingListing(null); setSelectedPhotos([]); setRemainingEditPhotos([]); }}>{t.cancel}</button><button type="submit" className="primary-button" disabled={savingListing}>{savingListing ? ui("Saving…") : editingListing ? ui("Save changes") : t.submit + " →"}</button></div>
      </form></section></div>}

      {selectedListing && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) closeListingDetails(); }}><section ref={listingDialogRef} tabIndex={-1} className="modal detail-modal" role="dialog" aria-modal="true" aria-labelledby="detail-modal-title"><button className="close-button detail-close" onClick={closeListingDetails} aria-label={ui("Close")}>×</button><div className="detail-art">{selectedListing.photo_urls?.length ? <><button type="button" className="detail-photo-open" onClick={() => setShowPhotoViewer(true)} aria-label={ui("View photo full screen")}><img className="detail-photo" src={selectedListing.photo_urls[Math.min(selectedPhotoIndex, selectedListing.photo_urls.length - 1)]} alt={`${selectedListing.title} photo ${selectedPhotoIndex + 1}`} /></button>{selectedListing.photo_urls.length > 1 && <><button type="button" className="detail-photo-arrow previous" onClick={() => changeListingPhoto(-1)} aria-label={ui("Previous photo")}>‹</button><button type="button" className="detail-photo-arrow next" onClick={() => changeListingPhoto(1)} aria-label={ui("Next photo")}>›</button></>}<span className="detail-photo-count">{selectedPhotoIndex + 1} / {selectedListing.photo_urls.length}</span></> : selectedListing.emoji}</div>{selectedListing.photo_urls?.length > 1 && <div className="detail-gallery" aria-label={ui("Listing photos")}>{selectedListing.photo_urls.map((url, index) => <button type="button" className={`detail-gallery-thumb${selectedPhotoIndex === index ? " active" : ""}`} key={`${url}-${index}`} onClick={() => { setSelectedPhotoIndex(index); setShowPhotoViewer(false); }} aria-label={`${ui("Open photo")} ${index + 1}`} aria-pressed={selectedPhotoIndex === index}><img src={url} alt={`${selectedListing.title} photo ${index + 1}`} /></button>)}</div>}<span className="listing-category">{ui(selectedListing.category)}</span><button className="detail-save-button" onClick={() => toggleFavorite(selectedListing)}>{favoriteIds.includes(String(selectedListing.id)) ? `♥ ${ui("Saved")}` : `♡ ${ui("Save listing")}`}</button><button type="button" className="detail-share-button" onClick={() => shareListing(selectedListing)}>↗ {ui("Share listing")}</button><h2 id="detail-modal-title">{selectedListing.title}</h2><div className="detail-price">{selectedListing.category === "Jobs" ? formatJobSalary(selectedListing.details, ui) : formatListingPrice(selectedListing.price, selectedListing.currency) + " " + (selectedListing.suffix || "")}</div><p className="detail-location">📍 {selectedListing.city} · {ui(selectedListing.condition || "Used")}</p>{selectedListing.user_id && <button className="seller-summary-card" onClick={() => setSellerProfileId(selectedListing.user_id)}><span className="seller-summary-avatar">👤</span><span className="seller-summary-content"><b>{selectedListing.user_id === user?.id ? ui("Your seller profile") : ui("View seller profile")}</b><small>{ui("Member information and seller reputation")}</small>{sellerTrust[selectedListing.user_id] && <span className="seller-summary-reputation">{sellerTrust[selectedListing.user_id].emailVerified && <span className="verification-badge">✓ {ui("Email verified")}</span>}{sellerTrust[selectedListing.user_id].phoneVerified && <span className="verification-badge">✓ {ui("Phone verified")}</span>}<span className="seller-tenure-chip">{formatSellerTenure(sellerTrust[selectedListing.user_id].createdAt, language)}</span>{sellerTrust[selectedListing.user_id].reviewCount > 0 ? <span className="listing-rating">★ {sellerTrust[selectedListing.user_id].averageRating.toFixed(1)} · {sellerTrust[selectedListing.user_id].reviewCount} {ui("reviews")}</span> : <span className="seller-no-reviews">{ui("No reviews yet")}</span>}</span>}</span><span className="seller-summary-arrow">→</span></button>}{selectedListing.category === "Jobs" && <div className="detail-category-meta detail-facts-grid"><p><b>{ui("Company:")}</b> {selectedListing.details?.companyName || ui("Not specified")}</p><p><b>{ui("Employment:")}</b> {selectedListing.details?.employmentType ? ui(selectedListing.details.employmentType) : ui("Full-time")} · {selectedListing.details?.workMode ? ui(selectedListing.details.workMode) : ui("On-site")}</p><p><b>{ui("Experience:")}</b> {selectedListing.details?.experience ? ui(selectedListing.details.experience) : ui("Not specified")} · <b>{ui("Schedule:")}</b> {selectedListing.details?.workSchedule ? ui(selectedListing.details.workSchedule) : ui("Not specified")}</p><p><b>{ui("Contact:")}</b> {selectedListing.details?.contactPhone || selectedListing.details?.contactEmail || ui("Message the employer")}</p>{selectedListing.details?.requirements && <p><b>{ui("Requirements:")}</b> {selectedListing.details.requirements}</p>}</div>}{selectedListing.category === "Real Estate" && <div className="detail-category-meta detail-facts-grid"><p><b>{ui("Offer:")}</b> {selectedListing.details?.listingType ? ui(selectedListing.details.listingType) : ui("For sale")} · {selectedListing.details?.propertyType ? ui(selectedListing.details.propertyType) : ui("Property")}</p>{selectedListing.details?.listingType === "For rent" && <p><b>{ui("Rental period")}:</b> {ui(getRentalPeriod(selectedListing.details))}</p>}<p><b>{ui("Area:")}</b> {selectedListing.details?.areaSqm ? selectedListing.details.areaSqm + " m²" : ui("Not specified")} · <b>{ui("Bedrooms:")}</b> {selectedListing.details?.bedrooms || "—"} · <b>{ui("Bathrooms:")}</b> {selectedListing.details?.bathrooms || "—"}</p><p><b>{ui("Floor:")}</b> {selectedListing.details?.floor || "—"} / {selectedListing.details?.totalFloors || "—"} · <b>{ui("Furnishing:")}</b> {selectedListing.details?.furnishing ? ui(selectedListing.details.furnishing) : ui("Not specified")}</p><p><b>{ui("Location:")}</b> {[selectedListing.details?.district, selectedListing.details?.address].filter(Boolean).join(", ") || selectedListing.city}</p>{selectedListing.details?.amenities && <p><b>{ui("Features:")}</b> {selectedListing.details.amenities}</p>}</div>}{["Vehicles", "Electronics", "Home & Garden", "Fashion", "Sports", "Services"].includes(selectedListing.category) && <div className="detail-category-meta detail-facts-grid"><p><b>{ui("Subcategory")}:</b> {ui(selectedListing.details?.subcategory || "Not specified")}</p>{[["make", "Make / brand"], ["model", "Model"], ["year", "Year"], ["mileage", "Mileage (km)"], ["fuelType", "Fuel type"], ["transmission", "Transmission"], ["driveType", "Drive type"], ["engine", "Engine (L)"], ...getVehicleDetailFields(selectedListing.details), ["brand", "Brand"], ["storage", "Storage"], ["color", "Color"], ["warranty", "Warranty"], ["material", "Material"], ["dimensions", "Dimensions"], ["gender", "Collection"], ["size", "Size"], ["experience", "Experience"], ["serviceArea", "Service area"], ["availability", "Availability"]].filter(([key]) => selectedListing.details?.[key]).map(([key, label]) => <p key={key}><b>{ui(label)}:</b> {ui(String(selectedListing.details[key]))}</p>)}</div>}<p className="detail-description">{selectedListing.description || ui("Contact the seller for more information.")}</p><aside className="detail-safety-notice"><strong>🛡️ {ui("Buy safely on GoMarket")}</strong><p>{ui("Never pay a deposit before seeing the item. Meet in a safe public place, inspect the item before paying, and never share passwords or verification codes.")}</p></aside><button className="primary-button full-button" onClick={() => startConversation(selectedListing)} disabled={!selectedListing.user_id || selectedListing.user_id === user?.id}>{selectedListing.user_id === user?.id ? ui("Your listing") : ui("Message seller")}</button>
      {selectedListing.user_id && selectedListing.user_id !== user?.id && <div className="buyer-contact-quick-actions" aria-label={ui("Quick contact options")}>
        <button type="button" onClick={() => startConversation(selectedListing, ui(selectedListing.category === "Jobs" ? "Hi, is this vacancy still available? Could you share more details?" : selectedListing.category === "Real Estate" ? "Hi, is this property still available? Could I arrange a viewing?" : "Hi, is this listing still available?"))}>{ui(selectedListing.category === "Jobs" ? "Ask about vacancy" : selectedListing.category === "Real Estate" ? "Ask about viewing" : "Ask if available")}</button>
        {selectedListing.category !== "Jobs" && <button type="button" onClick={() => startConversation(selectedListing, ui("Hi, is the price negotiable?"))}>{ui("Discuss the price")}</button>}
        {selectedListing.category !== "Jobs" && <button type="button" onClick={() => startConversation(selectedListing, ui(selectedListing.category === "Real Estate" ? "Could we arrange a viewing at a convenient time?" : "Could we arrange a safe place and time to meet?"))}>{ui(selectedListing.category === "Real Estate" ? "Arrange a viewing" : "Arrange a meetup")}</button>}
      </div>}
      <div className="detail-safety-actions">{selectedListing.user_id && selectedListing.user_id !== user?.id && <button className="text-button" onClick={() => { if (!user) { setShowAuth(true); return; } setReportingListing(selectedListing); }}>⚑ {ui("Report this listing")}</button>}</div><button className="secondary-button full-button" onClick={closeListingDetails}>{ui("Close")}</button></section></div>}
      {showPhotoViewer && selectedListing?.photo_urls?.length > 0 && <div ref={photoViewerDialogRef} tabIndex={-1} className="photo-viewer-backdrop" role="dialog" aria-modal="true" aria-label={ui("Photo preview")} onClick={() => setShowPhotoViewer(false)} onTouchStart={(event) => { photoTouchStartX.current = event.touches.length === 1 ? event.touches[0].clientX : null; }} onTouchEnd={(event) => { const startX = photoTouchStartX.current; const endX = event.changedTouches.length === 1 ? event.changedTouches[0].clientX : null; photoTouchStartX.current = null; if (startX === null || endX === null) return; const delta = endX - startX; if (Math.abs(delta) > 45) changeListingPhoto(delta < 0 ? 1 : -1); }} onTouchCancel={() => { photoTouchStartX.current = null; }}><button type="button" className="photo-viewer-close" onClick={() => setShowPhotoViewer(false)} aria-label={ui("Close")}>×</button>{selectedListing.photo_urls.length > 1 && <button type="button" className="photo-viewer-arrow previous" onClick={(event) => { event.stopPropagation(); changeListingPhoto(-1); }} aria-label={ui("Previous photo")}>‹</button>}<img className="photo-viewer-image" src={selectedListing.photo_urls[Math.min(selectedPhotoIndex, selectedListing.photo_urls.length - 1)]} alt={`${selectedListing.title} photo ${selectedPhotoIndex + 1}`} onClick={(event) => event.stopPropagation()} />{selectedListing.photo_urls.length > 1 && <button type="button" className="photo-viewer-arrow next" onClick={(event) => { event.stopPropagation(); changeListingPhoto(1); }} aria-label={ui("Next photo")}>›</button>}<span className="photo-viewer-count" aria-live="polite" aria-atomic="true" role="status">{selectedPhotoIndex + 1} / {selectedListing.photo_urls.length}</span></div>}
      {showAdmin && user && isAdmin && <AdminDashboard language={language} user={user} onClose={() => setShowAdmin(false)} />}
      {showHelp && <div className="modal-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget) setShowHelp(false); }}><section ref={helpDialogRef} tabIndex={-1} className="modal help-center-modal" role="dialog" aria-modal="true" aria-labelledby="help-center-title"><div className="modal-heading"><div><span className="eyebrow">{ui("GOMARKET GUIDE")}</span><h2 id="help-center-title">{ui("Help center")}</h2><p className="support-intro">{ui("Find quick answers to common questions about using GoMarket.")}</p></div><button className="close-button" onClick={() => setShowHelp(false)} aria-label={ui("Close")}>×</button></div><div className="help-center-content"><article><h3>{ui("Buying and contacting sellers")}</h3><p>{ui("Open an ad and choose Message seller to contact the seller. Keep conversations and payment discussions inside GoMarket where possible.")}</p></article><article><h3>{ui("Posting and managing ads")}</h3><p>{ui("Sign in, choose Sell, add accurate details and genuine photos, then publish your ad. You can edit, mark as sold or delete your ads from My Ads.")}</p></article><article><h3>{ui("Account and login")}</h3><p>{ui("Confirm your email after registration. Use Forgot password if you cannot sign in. Never share your password or verification codes.")}</p></article><article><h3>{ui("Safety and reporting")}</h3><p>{ui("Meet in a safe public place, inspect items before paying, and avoid sending money in advance to unknown sellers. Use Report this listing or block a user if something seems suspicious.")}</p></article></div><div className="modal-actions"><button className="secondary-button" onClick={() => { setShowHelp(false); if (!user) setShowAuth(true); else setShowSupport(true); }}>{ui("Still need help? Contact customer care")}</button><button className="primary-button" onClick={() => setShowHelp(false)}>{ui("Close")}</button></div></section></div>}\n      {showSupport && user && <SupportCenter language={language} user={user} onClose={() => setShowSupport(false)} />}
      
      {reportingListing && user && <ReportListing language={language} listing={reportingListing} user={user} onClose={() => setReportingListing(null)} onSubmitted={() => { setReportingListing(null); setNotice(ui("Thank you. Your report has been sent to the moderation team.")); window.setTimeout(() => setNotice(""), 4000); }} />}

      {!showMessages && <div className="gm-accessibility">
        {showAccessibility && <section id="gm-accessibility-panel" className="gm-accessibility-panel" role="dialog" aria-modal="false" aria-labelledby="gm-accessibility-title">
          <div className="gm-accessibility-heading">
            <strong id="gm-accessibility-title">{language === "KA" ? "ხელმისაწვდომობა" : language === "RU" ? "Специальные возможности" : "Accessibility"}</strong>
            <button type="button" onClick={() => setShowAccessibility(false)} aria-label={language === "KA" ? "დახურვა" : language === "RU" ? "Закрыть" : "Close"}>×</button>
          </div>
          <div className="gm-accessibility-group">
            <span>{language === "KA" ? "ტექსტის ზომა" : language === "RU" ? "Размер текста" : "Text size"}</span>
            <div className="gm-accessibility-options">
              <button type="button" aria-pressed={accessibilityText === "normal"} className={accessibilityText === "normal" ? "active" : ""} onClick={() => setAccessibilityText("normal")}>A</button>
              <button type="button" aria-pressed={accessibilityText === "large"} className={accessibilityText === "large" ? "active" : ""} onClick={() => setAccessibilityText("large")}>A+</button>
              <button type="button" aria-pressed={accessibilityText === "xlarge"} className={accessibilityText === "xlarge" ? "active" : ""} onClick={() => setAccessibilityText("xlarge")}>A++</button>
            </div>
          </div>
          <label className="gm-accessibility-toggle"><input type="checkbox" checked={accessibilityContrast} onChange={(event) => setAccessibilityContrast(event.target.checked)} /><span>{language === "KA" ? "მაღალი კონტრასტი" : language === "RU" ? "Высокая контрастность" : "High contrast"}</span></label>
          <label className="gm-accessibility-toggle"><input type="checkbox" checked={accessibilityMotion} onChange={(event) => setAccessibilityMotion(event.target.checked)} /><span>{language === "KA" ? "მოძრაობის შემცირება" : language === "RU" ? "Уменьшить анимацию" : "Reduce motion"}</span></label>
          <p>{language === "KA" ? "პარამეტრები შეინახება ამ მოწყობილობაზე." : language === "RU" ? "Настройки сохраняются на этом устройстве." : "Your settings are saved on this device."}</p>
        </section>}
        <button type="button" className="gm-accessibility-launcher" aria-expanded={showAccessibility} aria-controls="gm-accessibility-panel" onClick={() => setShowAccessibility((value) => !value)}>
          <span aria-hidden="true">◉</span> {language === "KA" ? "ხელმისაწვდომობა" : language === "RU" ? "Доступность" : "Accessibility"}
        </button>
      </div>}
      {user && !showMessages && <button type="button" className="floating-messages-launcher" onClick={() => { setActiveConversationId(null); setShowMessages(true); }} aria-label={ui("Messages")}>💬 <span>{ui("Messages")}</span>{unreadMessages > 0 && <i>{unreadMessages > 99 ? "99+" : unreadMessages}</i>}</button>}
      {showMessages && user && (
        <Messages
          language={language}
          user={user}
          initialConversationId={activeConversationId}
          onClose={() => { setShowMessages(false); setActiveConversationId(null); }}
          onOpenSellerProfile={(sellerId) => { if (sellerId) { setShowMessages(false); setSellerProfileId(sellerId); } }}
        />
      )}
      {sellerProfileId && <SellerProfile language={language} sellerId={sellerProfileId} user={user} onClose={() => setSellerProfileId(null)} onRequireLogin={() => setShowAuth(true)} onListingSelect={(item) => { setSellerProfileId(null); setShowMessages(false); openListingDetails(item); }} />}
    </div>
  );
}
