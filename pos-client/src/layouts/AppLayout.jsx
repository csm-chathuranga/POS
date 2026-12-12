import { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { Outlet, NavLink, useNavigate, useLocation, useNavigation } from 'react-router-dom';
import { useDispatch, useSelector } from 'react-redux';
import { logout, setCredentials, selectCurrentUser, selectRole, selectToken, selectFeatures, selectAllFeatures } from '../features/auth/authSlice';
import { useMeQuery } from '../features/auth/authApi';
import { useLocale } from '../contexts/LocaleContext';
import { useTheme } from '../contexts/ThemeContext';
import { useConnectivity } from '../contexts/ConnectivityContext';
import { syncAll, syncOfflineQueue } from '../services/cacheSync';
import { refreshProductCache } from '../hooks/useProductCache';
import { getPendingCount, OFFLINE_LIMIT } from '../services/offlineQueue';
import { electronAPI } from '../services/electronBridge';
import InstallPWA from '../components/InstallPWA';
import NotificationDrawer, { useNotifBadge } from '../components/NotificationDrawer';
import OfflineInvoicesDrawer from '../components/OfflineInvoicesDrawer';
import SyncBlocker from '../components/SyncBlocker';
import DailyConnectionGate from '../components/DailyConnectionGate';
import { api } from '../app/baseApi';
import { getApiUrl } from '../config/runtimeConfig';
import { useGetFeaturesQuery } from '../features/roles/rolesApi';
import { useGetLowStockCountQuery } from '../features/products/productsApi';

const settingsApi = api.injectEndpoints({
  endpoints: b => ({
    getLayoutSettings: b.query({ query: () => '/settings', providesTags: ['Settings'] }),
  }),
  overrideExisting: false,
});

const API = getApiUrl();

const TUTORIALS = [
  { id: 'Pt5_gFnHugc', title: 'Login & Getting Started', si_title: 'ලොගින් සහ ආරම්භය',              desc: 'How to sign in to the system'       },
  { id: 'H21_cwd4rnU', title: 'Settings',                si_title: 'සැකසුම්',                        desc: 'Configure your POS settings'        },
  { id: '6stflHu-kLc', title: 'Add Product & Category',  si_title: 'නිෂ්පාදන සහ වර්ගය එකතු කිරීම', desc: 'Add new products and categories'    },
  { id: '1ImnZkjY04A', title: 'Add Supplier & Goods',    si_title: 'සැපයුම්කරු සහ භාණ්ඩ',           desc: 'Manage suppliers and incoming goods' },
  { id: 'Ld3AbVIbYpY', title: 'Billing',                 si_title: 'බිල්පත් කිරීම',                 desc: 'Process customer bills and payments' },
  { id: 'TNT8UnF9Wtw', title: 'Sale History',            si_title: 'විකිණුම් ඉතිහාසය',              desc: 'View and manage past sales records'  },
];

// ─── Icons ────────────────────────────────────────────────────────────────────
const Icons = {
  dashboard: <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="3" y="3" width="7" height="7" rx="1" strokeWidth={2}/><rect x="14" y="3" width="7" height="7" rx="1" strokeWidth={2}/><rect x="3" y="14" width="7" height="7" rx="1" strokeWidth={2}/><rect x="14" y="14" width="7" height="7" rx="1" strokeWidth={2}/></svg>,
  pos:       <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7H6a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3m-1-4H9m0 0a2 2 0 0 0 0 4h6a2 2 0 0 0 0-4M9 3h6"/></svg>,
  sales:     <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2m-6 9l2 2 4-4"/></svg>,
  products:  <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>,
  purchases: <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 8h14M5 8a2 2 0 1 1 0-4h14a2 2 0 1 1 0 4M5 8v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8m-9 4h4"/></svg>,
  customers: <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4" strokeWidth={2}/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M23 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>,
  suppliers:  <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 21V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v16m14 0h2m-2 0h-5m-9 0H3m2 0h5M9 7h1m-1 4h1m4-4h1m-1 4h1m-5 10v-5a1 1 0 0 1 1-1h2a1 1 0 0 1 1 1v5m-4 0h4"/></svg>,
  categories: <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 7h.01M7 3h5c.512 0 1.024.195 1.414.586l7 7a2 2 0 0 1 0 2.828l-5 5a2 2 0 0 1-2.828 0l-7-7A2 2 0 0 1 3 10V5a2 2 0 0 1 2-2z"/></svg>,
  users:     <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4.354a4 4 0 1 1 0 5.292M15 21H3v-1a6 6 0 0 1 12 0v1zm0 0h6v-1a6 6 0 0 0-9-5.197"/></svg>,
  settings:  <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10.325 4.317c.426-1.756 2.924-1.756 3.35 0a1.724 1.724 0 0 0 2.573 1.066c1.543-.94 3.31.826 2.37 2.37a1.724 1.724 0 0 0 1.065 2.572c1.756.426 1.756 2.924 0 3.35a1.724 1.724 0 0 0-1.066 2.573c.94 1.543-.826 3.31-2.37 2.37a1.724 1.724 0 0 0-2.572 1.065c-.426 1.756-2.924 1.756-3.35 0a1.724 1.724 0 0 0-2.573-1.066c-1.543.94-3.31-.826-2.37-2.37a1.724 1.724 0 0 0-1.065-2.572c-1.756-.426-1.756-2.924 0-3.35a1.724 1.724 0 0 0 1.066-2.573c-.94-1.543.826-3.31 2.37-2.37.996.608 2.296.07 2.572-1.065z"/><circle cx="12" cy="12" r="3" strokeWidth={2}/></svg>,
  upload:    <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16v2a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2v-2M12 3v12m0 0l-3-3m3 3l3-3"/></svg>,
  intake:    <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="3" y="4" width="2" height="16" rx="1" strokeWidth={2}/><rect x="7" y="4" width="1" height="16" rx="0.5" strokeWidth={2}/><rect x="10" y="4" width="3" height="16" rx="1" strokeWidth={2}/><rect x="15" y="4" width="1" height="16" rx="0.5" strokeWidth={2}/><rect x="18" y="4" width="3" height="16" rx="1" strokeWidth={2}/></svg>,
  credit:    <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><rect x="2" y="5" width="20" height="14" rx="2" strokeWidth={2}/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2 10h20M6 15h4"/></svg>,
  reports:   <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 19v-6a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2zm0 0V9a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v10m-6 0a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2m0 0V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v14a2 2 0 0 0-2 2h-2a2 2 0 0 1-2-2z"/></svg>,
  calculator: <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 7h6m0 10v-3m-3 3h.01M9 17h.01M9 14h.01M12 14h.01M15 11h.01M12 11h.01M9 11h.01M7 21h10a2 2 0 0 0 2-2V5a2 2 0 0 0-2-2H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2z"/></svg>,
  truck:      <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 17a2 2 0 1 1-4 0 2 2 0 0 1 4 0zm10 0a2 2 0 1 1-4 0 2 2 0 0 1 4 0z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 16V6a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h1m8-1h3m0 0h1a1 1 0 0 0 1-1v-5l-3-4H14a1 1 0 0 0-1 1v8m0 0H9"/></svg>,
  clipboard:  <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2M9 12h6M9 16h4"/></svg>,
  store:      <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 9l9-7 9 7v11a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 22V12h6v10"/></svg>,
  route:      <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><circle cx="6" cy="19" r="2" strokeWidth={2}/><circle cx="18" cy="5" r="2" strokeWidth={2}/><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 17V9a6 6 0 0 1 6-6h2M18 7v8a6 6 0 0 1-6 6h-2"/></svg>,
  payslip:    <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 9V7a2 2 0 0 0-2-2H5a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2m2 4h10a2 2 0 0 0 2-2v-6a2 2 0 0 0-2-2H9a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2zm7-5a2 2 0 1 1-4 0 2 2 0 0 1 4 0z"/></svg>,
  'message-square': <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>,
  logout:    <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M17 16l4-4m0 0l-4-4m4 4H7m6 4v1a3 3 0 0 1-3 3H6a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3h4a3 3 0 0 1 3 3v1"/></svg>,
  bell:      <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0 1 18 14.158V11a6.002 6.002 0 0 0-4-5.659V5a2 2 0 1 0-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 1 1-6 0v-1m6 0H9"/></svg>,
  chevronsRight: <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M13 5l7 7-7 7M6 5l7 7-7 7"/></svg>,
  chevronsLeft:  <svg className="w-4 h-4 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M11 19l-7-7 7-7m7 14l-7-7 7-7"/></svg>,
};

const PAGE_TITLE_KEYS = {
  '/dashboard':        'page.dashboard',
  '/sales/create':     'page.new_sale',
  '/sales':            'page.sales',
  '/invoices':         'Day End',
  '/invoices/create':  'New Day End Entry',
  '/products':         'page.products',
  '/products/create':  'page.new_product',
  '/products/intake':  'Stock Intake',
  '/purchases':        'page.purchases',
  '/purchases/create': 'page.new_purchase',
  '/customers':        'page.customers',
  '/credit':           'nav.credit_book',
  '/suppliers':        'page.suppliers',
  '/supplier-credit':        'Supplier Payables',
  '/supplier-returns':       'Supplier Returns',
  '/supplier-returns/create':'New Supplier Return',
  '/categories':       'page.categories',
  '/users':            'page.users',
  '/settings':         'page.settings',
  '/admin/data-import':      'Data Import',
  '/admin/provision-tenant': 'Provision Tenant',
  '/admin/modules':                          'Modules',
  '/accounting':                'Accounting',
  '/accounting/journal/create': 'New Journal Entry',
  '/loading-sheets':            'Loading Sheets',
  '/coop-city':                 'Coop City',
  '/payroll':                   'Payroll',
  '/reports':          'page.reports',
};

const roleColor = { admin: 'bg-red-500', manager: 'bg-orange-500', cashier: 'bg-green-500' };

export default function AppLayout() {
  const dispatch  = useDispatch();
  const navigate  = useNavigate();
  const location  = useLocation();
  const user           = useSelector(selectCurrentUser);
  const role           = useSelector(selectRole);
  const token          = useSelector(selectToken);
  const features       = useSelector(selectFeatures);    // null = admin (all access)
  const storedFeatures = useSelector(selectAllFeatures);
  const isAdmin        = role === 'admin';
  const isManager      = isAdmin || role === 'manager';
  const canSee         = key => isAdmin || features === null || features.includes(key);

  // Fallback: fetch features from API if store is empty (e.g. old cached session)
  const { data: fetchedFeatures } = useGetFeaturesQuery(undefined, {
    skip: storedFeatures.length > 0 || !token,
  });
  const allFeatures = storedFeatures.length > 0 ? storedFeatures : (fetchedFeatures || []);
  const { t } = useLocale();

  // Refresh user features from server on every app load
  const { data: meData } = useMeQuery(undefined, { skip: !token, refetchOnMountOrArgChange: true });
  useEffect(() => {
    if (meData) dispatch(setCredentials({ token, ...meData }));
  }, [meData]);

  const { isOnline, wasOffline } = useConnectivity();
  const { theme, setTheme } = useTheme();
  const navigation = useNavigation();
  const [syncing, setSyncing]       = useState(false);
  const [pendingCount, setPending]  = useState(0);
  const syncedOnceRef               = useRef(false);

  const { data: layoutSettings } = settingsApi.useGetLayoutSettingsQuery(undefined, { skip: !token });

  const [notifOpen, setNotifOpen] = useState(false);
  const [offlineDrawerOpen, setOfflineDrawerOpen] = useState(false);
  const notifCount = useNotifBadge(token);
  const { data: lowStockData } = useGetLowStockCountQuery(undefined, { skip: !token, pollingInterval: 300000 });
  const lowStockCount = lowStockData?.count || 0;

  const [posCartCount, setPosCartCount] = useState(() => {
    try { const c = JSON.parse(localStorage.getItem('pos_cart') || 'null'); return c?.length || 0; }
    catch { return 0; }
  });
  useEffect(() => {
    const handler = e => setPosCartCount(e.detail?.count ?? 0);
    window.addEventListener('pos-cart-change', handler);
    return () => window.removeEventListener('pos-cart-change', handler);
  }, []);

  const [collapsed, setCollapsed] = useState(
    () => window.matchMedia('(max-width: 1349px)').matches || localStorage.getItem('sidebar_collapsed') === 'true'
  );
  const [sidebarHover, setSidebarHover] = useState(false);

  // Auto-collapse below the wide (1350px) breakpoint
  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1349px)');
    const handler = e => {
      if (e.matches) {
        setCollapsed(true);
      } else {
        setCollapsed(localStorage.getItem('sidebar_collapsed') === 'true');
      }
    };
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [routing, setRouting] = useState(false);
  const [shopInfo, setShopInfo] = useState({ shop_name: '', shop_logo: '' });
  const [tutorialOpen, setTutorialOpen] = useState(false);
  const [activeVideo, setActiveVideo] = useState(TUTORIALS[0]);

  useEffect(() => {
    setRouting(true);
    const t = setTimeout(() => setRouting(false), 350);
    return () => clearTimeout(t);
  }, [location.pathname]);

  useEffect(() => {
    fetch(`${API}/api/settings/public`)
      .then(r => r.json())
      .then(d => setShopInfo(d))
      .catch(() => {});
  }, []);

  // Update favicon when shop logo changes
  useEffect(() => {
    if (!shopInfo.shop_logo) return;
    let link = document.querySelector("link[rel~='icon']");
    if (!link) {
      link = document.createElement('link');
      link.rel = 'icon';
      document.head.appendChild(link);
    }
    link.href = shopInfo.shop_logo;
  }, [shopInfo.shop_logo]);

  // Update page title: "Page Name — Shop Name"
  useEffect(() => {
    const key = PAGE_TITLE_KEYS[location.pathname];
    const page = key ? t(key) : '';
    const shop = shopInfo.shop_name || 'POS';
    document.title = page ? `${page} — ${shop}` : shop;
  }, [location.pathname, shopInfo.shop_name, t]);

  // Poll pending count every 3 s so SyncBlocker stays accurate
  useEffect(() => {
    const refresh = async () => {
      const count = await getPendingCount();
      setPending(count);
      electronAPI.reportSyncStatus({ pending: count });
    };
    refresh();
    const id = setInterval(refresh, 3000);
    return () => clearInterval(id);
  }, []);

  async function runSync() {
    if (!isOnline) return;
    setSyncing(true);
    await syncOfflineQueue();
    await syncAll();
    setSyncing(false);
    dispatch(api.util.invalidateTags(['Categories', 'Customers', 'Suppliers', 'Products', 'Sales']));
    refreshProductCache();
    const count = await getPendingCount();
    setPending(count);
    electronAPI.reportSyncStatus({ pending: count });
  }

  // Sync local cache on first load; drain offline queue when connectivity restores
  useEffect(() => {
    if (!isOnline || !token) return;
    if (syncedOnceRef.current && !wasOffline) return;
    const firstSync = !syncedOnceRef.current;
    syncedOnceRef.current = true;
    setSyncing(true);
    const work = firstSync
      ? syncAll()
      : syncOfflineQueue().then(() => syncAll());
    work.finally(async () => {
      setSyncing(false);
      dispatch(api.util.invalidateTags(['Categories', 'Customers', 'Suppliers', 'Products', 'Sales']));
      refreshProductCache();
      const count = await getPendingCount();
      setPending(count);
      electronAPI.reportSyncStatus({ pending: count });
    });
  }, [isOnline, wasOffline, token]);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  // Apply global zoom — same logic as old app.js (disabled on mobile)
  const [zoomScale, setZoomScale] = useState(1);
  useEffect(() => {
    if (!layoutSettings) return;
    if (window.innerWidth < 768) { setZoomScale(1); return; }
    const autoScale = layoutSettings.pos_auto_scale !== '0' && layoutSettings.pos_auto_scale !== false;
    let scale = 1;
    if (autoScale) {
      scale = window.screen.width < 1500 ? 0.8 : 1;
    } else {
      scale = parseInt(layoutSettings.pos_scale_value || '100', 10) / 100;
    }
    setZoomScale(scale);
  }, [layoutSettings]);

  const isPOS       = location.pathname === '/sales/create';
  const hideHeader  = isPOS || /^\/sales\/\d+$/.test(location.pathname);

  // On mobile drawer, always show full labels regardless of collapsed state
  // Also expand visually when hovering the collapsed sidebar
  const displayCollapsed = collapsed && !mobileOpen && !sidebarHover;

  const pageTitleKey = Object.entries(PAGE_TITLE_KEYS).find(([path]) =>
    location.pathname === path || location.pathname.startsWith(path + '/')
  )?.[1];
  const pageTitle = pageTitleKey ? t(pageTitleKey) : 'LMUC POS';

  // Items that only admin can see regardless of feature assignment
  const ADMIN_ONLY = new Set(['data_import', 'role_permissions']);
  // Items that work offline
  const OFFLINE_OK = new Set(['new_sale', 'sales']);
  // Items that get the POS highlight badge
  const HIGHLIGHT  = new Set(['new_sale']);
  // Items where NavLink `end` prop is needed to avoid matching sub-routes as active
  const NAV_END    = new Set(['products', 'sales', 'dashboard', 'settings', 'invoices']);

  function featureToNav(f) {
    const navKey = `nav.${f.key}`;
    return {
      to:        f.path,
      label:     t(navKey) !== navKey ? t(navKey) : f.label,
      icon:      Icons[f.icon] || Icons.dashboard,
      feature:   f.key,
      offlineOk: f.offline_ok || OFFLINE_OK.has(f.key),
      highlight:  HIGHLIGHT.has(f.key),
      end:        NAV_END.has(f.key),
    };
  }

  const mainNav = allFeatures
    .filter(f => f.group === 'main' && canSee(f.key))
    .map(featureToNav);

  const pinnedNav = mainNav.filter(n => n.highlight);
  const scrollNav = mainNav.filter(n => !n.highlight);

  const mgmtNav = allFeatures
    .filter(f => f.group === 'mgmt' && canSee(f.key) && (!ADMIN_ONLY.has(f.key) || role === 'admin'))
    .map(featureToNav);

  const financeNav = allFeatures
    .filter(f => f.group === 'finance' && canSee(f.key))
    .map(featureToNav);

  function toggleCollapse() {
    setCollapsed(c => {
      const next = !c;
      localStorage.setItem('sidebar_collapsed', String(next));
      return next;
    });
  }

  function expandSidebar() {
    setCollapsed(false);
    localStorage.setItem('sidebar_collapsed', 'false');
  }

  function handleLogout() {
    dispatch(logout());
    dispatch(api.util.resetApiState());
    navigate('/login');
  }

  const dark = theme === 'dark';

  function navCls(isActive) {
    const base = `flex items-center py-2.5 rounded-xl text-base font-medium transition-all duration-150 whitespace-nowrap overflow-hidden
      ${displayCollapsed ? 'justify-center px-0 w-10 mx-auto' : 'gap-3 px-3'}`;
    if (isActive) return `${base} bg-blue-600 text-white shadow-md shadow-blue-600/30`;
    return `${base} text-white/80 hover:text-white hover:bg-white/10`;
  }

  function navClsLocked() {
    return `flex items-center py-2.5 rounded-xl text-base font-medium whitespace-nowrap overflow-hidden cursor-not-allowed opacity-40
      text-white/40
      ${displayCollapsed ? 'justify-center px-0 w-10 mx-auto' : 'gap-3 px-3'}`;
  }

  const zoomStyle = zoomScale !== 1 ? {
    zoom: zoomScale,
    width:  `${100 / zoomScale}vw`,
    height: `${100 / zoomScale}vh`,
  } : {};

  return (
    <DailyConnectionGate>
    <div style={{ ...zoomStyle, ...(theme === 'dark' ? { backgroundColor: '#1c1c1c' } : { backgroundColor: '#e5e7eb' }) }} className="flex h-screen overflow-hidden">

      {/* ── Mobile overlay backdrop ─────────────────────────────────────── */}
      {mobileOpen && (
        <div
          className="fixed inset-0 z-[998] bg-black/50 md:hidden print:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* ── Sidebar ────────────────────────────────────────────────────────── */}
      <aside
        onMouseEnter={() => collapsed && setSidebarHover(true)}
        onMouseLeave={() => setSidebarHover(false)}
        className={`print:hidden flex flex-col shrink-0 select-none transition-all duration-300 overflow-hidden
          fixed inset-y-0 left-0 z-[999] w-64
          ${mobileOpen ? 'translate-x-0' : '-translate-x-full'}
          md:static md:translate-x-0 md:z-auto md:inset-y-auto md:left-auto
          ${collapsed ? 'md:w-[62px]' : 'md:w-56'}
          border-r border-[#2a2a2a]`} style={{ backgroundColor: '#141414' }}>

        {/* Brand / Logo */}
        <div className={`shrink-0 flex items-center transition-all duration-300
          border-b border-[#2a2a2a]
          ${displayCollapsed ? 'justify-center py-3 px-0' : 'px-4 py-3 gap-2.5'}`}>
          <div className="w-10 h-10 rounded-full flex items-center justify-center font-extrabold text-sm shrink-0 overflow-hidden border-2 bg-slate-700 border-[#2a2a2a] text-white">
            {shopInfo.shop_logo
              ? <img src={shopInfo.shop_logo} alt="logo" className="w-full h-full object-cover" />
              : <span>{(shopInfo.shop_name || 'L')[0].toUpperCase()}</span>
            }
          </div>
          {!displayCollapsed && (
            <div className="min-w-0">
              <p className="font-bold text-sm leading-tight truncate text-white">
                {shopInfo.shop_name || 'LMUC POS'}
              </p>
              <p className="text-xs text-slate-400">Point of Sale</p>
            </div>
          )}
        </div>

        {/* Pinned New Sale button */}
        {pinnedNav.length > 0 && (
          <div className={`shrink-0 pt-2 pb-1 border-b border-[#2a2a2a] ${displayCollapsed ? 'px-1' : 'px-2'}`}>
            {pinnedNav.map(({ to, label, icon, offlineOk }) => {
              const locked = !isOnline && !offlineOk;
              return locked ? (
                <div key={to} className={`flex items-center py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap overflow-hidden cursor-not-allowed opacity-40 text-white/40 ${displayCollapsed ? 'justify-center px-0 w-10 mx-auto' : 'gap-3 px-3'}`}>
                  {icon}{!displayCollapsed && <span className="flex-1 truncate">{label}</span>}
                </div>
              ) : (
                <NavLink key={to} to={to}
                  title={displayCollapsed ? label : undefined}
                  onClick={() => { setMobileOpen(false); }}
                  className={`btn-gemini flex items-center py-2.5 rounded-xl text-sm font-semibold transition-all duration-150 whitespace-nowrap overflow-hidden text-white ${displayCollapsed ? 'justify-center px-0 w-10 mx-auto' : 'gap-3 px-3'}`}
                  style={{ boxShadow: '0 4px 14px rgba(155,114,203,0.45)' }}
                >
                  {icon}
                  {!displayCollapsed && <span className="flex-1 truncate">{label}</span>}
                  {!displayCollapsed && <span className="text-[10px] font-bold bg-white/25 px-1.5 py-0.5 rounded-md tracking-wide">POS</span>}
                </NavLink>
              );
            })}
          </div>
        )}

        {/* Nav */}
        <nav className={`flex-1 overflow-y-auto pt-2 pb-3 space-y-0.5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-[#1e1e1e] [&::-webkit-scrollbar-thumb]:bg-[#555] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:hover:bg-orange-500 ${displayCollapsed ? 'px-1' : 'px-2'}`}>
          {mainNav.map(({ to, label, icon, highlight, offlineOk, end: endProp }) => {
            const locked = !isOnline && !offlineOk;
            if (locked) {
              return (
                <div key={to}
                  title={locked ? t('nav.offline_locked') : (displayCollapsed ? label : undefined)}
                  className={navClsLocked()}
                >
                  {icon}
                  {!displayCollapsed && <span className="flex-1 truncate">{label}</span>}
                </div>
              );
            }
            return (
              <NavLink key={to} to={to}
                end={endProp || to === '/sales' || to === '/dashboard' || to === '/settings' || to === '/invoices'}
                title={displayCollapsed ? label : undefined}
                onClick={() => { setMobileOpen(false); if (to !== '/sales/create') expandSidebar(); }}
                className={({ isActive }) => navCls(isActive)}
              >
                {icon}
                {!displayCollapsed && <span className="flex-1 truncate">{label}</span>}
                {!displayCollapsed && highlight && (
                  <span className="text-[10px] font-bold bg-white/20 px-1.5 py-0.5 rounded-md">POS</span>
                )}
              </NavLink>
            );
          })}

          {mgmtNav.length > 0 && (
            <>
              <div className={`pt-4 pb-1.5 ${displayCollapsed ? 'flex justify-center' : 'px-3'}`}>
                {displayCollapsed
                  ? <div className={`w-5 border-t border-[#2a2a2a]`} />
                  : <p className={`text-xs font-semibold uppercase tracking-widest text-slate-500`}>{t('nav.management')}</p>
                }
              </div>
              {mgmtNav.map(({ to, label, icon, offlineOk }) => {
                const locked = !isOnline && !offlineOk;
                if (locked) {
                  return (
                    <div key={to}
                      title={locked ? t('nav.offline_locked') : (displayCollapsed ? label : undefined)}
                      className={navClsLocked()}
                    >
                      {icon}
                      {!displayCollapsed && <span className="flex-1 truncate">{label}</span>}
                    </div>
                  );
                }
                return (
                  <NavLink key={to} to={to}
                    end={to === '/settings'}
                    title={displayCollapsed ? label : undefined}
                    onClick={() => { setMobileOpen(false); expandSidebar(); }}
                    className={({ isActive }) => navCls(isActive)}
                  >
                    {icon}
                    {!displayCollapsed && <span className="flex-1 truncate">{label}</span>}
                  </NavLink>
                );
              })}
            </>
          )}
          {/* Finance nav (accounting, etc.) */}
          {financeNav.length > 0 && (
            <>
              <div className={`pt-4 pb-1.5 ${displayCollapsed ? 'flex justify-center' : 'px-3'}`}>
                {displayCollapsed
                  ? <div className="w-5 border-t border-[#2a2a2a]" />
                  : <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Finance</p>
                }
              </div>
              {financeNav.map(({ to, label, icon, offlineOk, end: endProp }) => {
                const locked = !isOnline && !offlineOk;
                if (locked) return (
                  <div key={to} title={displayCollapsed ? label : undefined} className={navClsLocked()}>
                    {icon}
                    {!displayCollapsed && <span className="flex-1 truncate">{label}</span>}
                  </div>
                );
                return (
                  <NavLink key={to} to={to} end={!!endProp}
                    title={displayCollapsed ? label : undefined}
                    onClick={() => { setMobileOpen(false); expandSidebar(); }}
                    className={({ isActive }) => navCls(isActive)}
                  >
                    {icon}
                    {!displayCollapsed && <span className="flex-1 truncate">{label}</span>}
                  </NavLink>
                );
              })}
            </>
          )}

          {/* Admin-only links */}
          {isAdmin && (
            <>
              <NavLink to="/admin/modules"
                title={displayCollapsed ? 'Modules' : undefined}
                onClick={() => { setMobileOpen(false); expandSidebar(); }}
                className={({ isActive }) => navCls(isActive)}
              >
                <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6zm10 0a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2V6zM4 16a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2zm10 0a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-2z"/></svg>
                {!displayCollapsed && <span className="flex-1 truncate">Modules</span>}
              </NavLink>
              <NavLink to="/admin/provision-tenant"
                title={displayCollapsed ? 'Provision Tenant' : undefined}
                onClick={() => { setMobileOpen(false); expandSidebar(); }}
                className={({ isActive }) => navCls(isActive)}
              >
                <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 1 0 0 4m0-4a2 2 0 1 1 0 4m-6 8a2 2 0 1 0 0-4m0 4a2 2 0 1 1 0-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 1 0 0-4m0 4a2 2 0 1 1 0-4m0 4v2m0-6V4"/></svg>
                {!displayCollapsed && <span className="flex-1 truncate">Provision Tenant</span>}
              </NavLink>
            </>
          )}
        </nav>

        {/* Bottom: collapse toggle + logout */}
        <div className={`shrink-0 py-3 space-y-1
          border-t border-[#2a2a2a]
          ${displayCollapsed ? 'px-1' : 'px-3'}`}>
          <button onClick={toggleCollapse}
            title={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            className={`hidden wide:flex items-center gap-2 py-2 rounded-xl transition-all duration-150 text-slate-400 hover:text-white hover:bg-white/10
              ${displayCollapsed ? 'justify-center w-10 mx-auto px-0' : 'px-3 w-full'}`}>
            {collapsed ? Icons.chevronsRight : Icons.chevronsLeft}
            {!displayCollapsed && <span className="text-sm font-medium">{t('btn.collapse')}</span>}
          </button>
          <button onClick={handleLogout} title={t('btn.logout')}
            className={`flex items-center gap-2 py-2 rounded-xl transition-all duration-150 text-slate-400 hover:text-white hover:bg-red-600/20
              ${displayCollapsed ? 'justify-center w-10 mx-auto px-0' : 'px-3 w-full'}`}>
            {Icons.logout}
            {!displayCollapsed && <span className="text-sm font-medium">{t('btn.logout')}</span>}
          </button>
        </div>
      </aside>

      {/* ── Hover drawer (portal — escapes all stacking contexts) ─────────── */}
      {collapsed && createPortal(
        <div
          onMouseEnter={() => setSidebarHover(true)}
          onMouseLeave={() => setSidebarHover(false)}
          className="fixed inset-y-0 left-0 w-56 flex flex-col select-none border-r border-[#2a2a2a] shadow-2xl shadow-black/70 z-[99999]"
          style={{
            backgroundColor: '#141414',
            transform: sidebarHover ? 'translateX(0)' : 'translateX(-100%)',
            transition: 'transform 220ms cubic-bezier(0.4,0,0.2,1)',
            pointerEvents: sidebarHover ? 'auto' : 'none',
          }}>
          {/* Brand */}
          <div className="shrink-0 flex items-center px-4 py-3 gap-2.5 border-b border-[#2a2a2a]">
            <div className="w-10 h-10 rounded-full flex items-center justify-center font-extrabold text-sm shrink-0 overflow-hidden border-2 bg-slate-700 border-[#2a2a2a] text-white">
              {shopInfo.shop_logo
                ? <img src={shopInfo.shop_logo} alt="logo" className="w-full h-full object-cover" />
                : <span>{(shopInfo.shop_name || 'L')[0].toUpperCase()}</span>}
            </div>
            <div className="min-w-0">
              <p className="font-bold text-sm leading-tight truncate text-white">{shopInfo.shop_name || 'LMUC POS'}</p>
              <p className="text-xs text-slate-400">Point of Sale</p>
            </div>
          </div>
          {/* Nav */}
          <nav className="flex-1 overflow-y-auto py-3 space-y-0.5 px-2">
            {mainNav.map(({ to, label, icon, highlight, offlineOk, end: endProp }) => {
              const locked = !isOnline && !offlineOk;
              if (locked) return (
                <div key={to} className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium whitespace-nowrap cursor-not-allowed opacity-40 text-white/40">
                  {icon}<span className="flex-1 truncate">{label}</span>
                </div>
              );
              return (
                <NavLink key={to} to={to}
                  end={endProp || to === '/sales' || to === '/dashboard' || to === '/settings' || to === '/invoices'}
                  onClick={() => setSidebarHover(false)}
                  className={({ isActive }) => `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 whitespace-nowrap
                    ${isActive ? 'bg-orange-500 text-white shadow-md shadow-orange-500/30' : 'text-white/80 hover:text-white hover:bg-white/10'}`}>
                  {icon}<span className="flex-1 truncate">{label}</span>
                  {highlight && <span className="text-[10px] font-bold bg-white/20 px-1.5 py-0.5 rounded-md">POS</span>}
                </NavLink>
              );
            })}
            {mgmtNav.length > 0 && (
              <>
                <div className="px-3 pt-4 pb-1.5">
                  <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">{t('nav.management')}</p>
                </div>
                {mgmtNav.map(({ to, label, icon, offlineOk }) => {
                  const locked = !isOnline && !offlineOk;
                  if (locked) return (
                    <div key={to} className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium cursor-not-allowed opacity-40 text-white/40">
                      {icon}<span className="flex-1 truncate">{label}</span>
                    </div>
                  );
                  return (
                    <NavLink key={to} to={to} end={to === '/settings'}
                      onClick={() => setSidebarHover(false)}
                      className={({ isActive }) => `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 whitespace-nowrap
                        ${isActive ? 'bg-orange-500 text-white shadow-md shadow-orange-500/30' : 'text-white/80 hover:text-white hover:bg-white/10'}`}>
                      {icon}<span className="flex-1 truncate">{label}</span>
                    </NavLink>
                  );
                })}
              </>
            )}
            {financeNav.length > 0 && (
              <>
                <div className="px-3 pt-4 pb-1.5">
                  <p className="text-xs font-semibold uppercase tracking-widest text-slate-500">Finance</p>
                </div>
                {financeNav.map(({ to, label, icon, offlineOk, end: endProp }) => {
                  const locked = !isOnline && !offlineOk;
                  if (locked) return (
                    <div key={to} className="flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium cursor-not-allowed opacity-40 text-white/40">
                      {icon}<span className="flex-1 truncate">{label}</span>
                    </div>
                  );
                  return (
                    <NavLink key={to} to={to} end={!!endProp} onClick={() => setSidebarHover(false)}
                      className={({ isActive }) => `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 whitespace-nowrap
                        ${isActive ? 'bg-orange-500 text-white shadow-md shadow-orange-500/30' : 'text-white/80 hover:text-white hover:bg-white/10'}`}>
                      {icon}<span className="flex-1 truncate">{label}</span>
                    </NavLink>
                  );
                })}
              </>
            )}
            {isAdmin && (
              <>
                <NavLink to="/admin/modules" onClick={() => setSidebarHover(false)}
                  className={({ isActive }) => `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 whitespace-nowrap
                    ${isActive ? 'bg-orange-500 text-white shadow-md shadow-orange-500/30' : 'text-white/80 hover:text-white hover:bg-white/10'}`}>
                  <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6zm10 0a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2V6zM4 16a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2zm10 0a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2a2 2 0 0 1-2 2h-2a2 2 0 0 1-2-2v-2z"/></svg>
                  <span className="flex-1 truncate">Modules</span>
                </NavLink>
                <NavLink to="/admin/provision-tenant" onClick={() => setSidebarHover(false)}
                  className={({ isActive }) => `flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm font-medium transition-all duration-150 whitespace-nowrap
                    ${isActive ? 'bg-orange-500 text-white shadow-md shadow-orange-500/30' : 'text-white/80 hover:text-white hover:bg-white/10'}`}>
                  <svg className="w-6 h-6 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 6V4m0 2a2 2 0 1 0 0 4m0-4a2 2 0 1 1 0 4m-6 8a2 2 0 1 0 0-4m0 4a2 2 0 1 1 0-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 1 0 0-4m0 4a2 2 0 1 1 0-4m0 4v2m0-6V4"/></svg>
                  <span className="flex-1 truncate">Provision Tenant</span>
                </NavLink>
              </>
            )}
          </nav>
          {/* Bottom */}
          <div className="shrink-0 py-3 space-y-1 border-t border-[#2a2a2a] px-3">
            <button onClick={toggleCollapse}
              className="hidden md:flex items-center gap-2 px-3 py-2 w-full rounded-xl transition-all text-slate-400 hover:text-white hover:bg-white/10">
              {Icons.chevronsLeft}
              <span className="text-sm font-medium">{t('btn.collapse')}</span>
            </button>
            <button onClick={handleLogout}
              className="flex items-center gap-2 px-3 py-2 w-full rounded-xl transition-all text-slate-400 hover:text-white hover:bg-red-600/20">
              {Icons.logout}
              <span className="text-sm font-medium">{t('btn.logout')}</span>
            </button>
          </div>
        </div>,
        document.body
      )}

      {/* ── Main area ──────────────────────────────────────────────────────── */}
      <div className="flex-1 flex flex-col min-w-0 overflow-hidden">

        {/* Route loading bar */}
        <div className={`h-0.5 w-full shrink-0 transition-opacity duration-200 print:hidden ${isPOS ? 'hidden' : routing ? 'opacity-100' : 'opacity-0'}`}>
          <div className={`h-full bg-orange-400 transition-all duration-300 ease-out ${routing ? 'w-3/4' : 'w-full'}`} />
        </div>

        {/* Top header */}
        {!hideHeader && (
          <header style={theme === 'dark' ? { backgroundColor: '#141414', borderColor: '#2a2a2a' } : {}} className="print:hidden h-14 bg-white border-b border-slate-200 flex items-center justify-between px-3 md:px-6 shrink-0 shadow-sm">
            <div className="flex items-center gap-2 md:gap-3">
              {/* Hamburger — mobile only */}
              <button
                onClick={() => setMobileOpen(o => !o)}
                className="md:hidden p-2 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#252525] rounded-xl transition-colors"
                aria-label="Open menu"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16"/>
                </svg>
              </button>
              <h1 className="text-sm md:text-base font-bold text-slate-800 dark:text-slate-100 truncate max-w-[140px] sm:max-w-none">{pageTitle}</h1>
              {!isOnline && (
                <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-red-100 border border-red-200">
                  <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                  <span className="text-xs font-semibold text-red-600 hidden sm:inline">Offline</span>
                </div>
              )}
              {isOnline && syncing && (
                <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-blue-50 border border-blue-200">
                  <svg className="w-3 h-3 text-blue-500 animate-spin" fill="none" viewBox="0 0 24 24">
                    <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                    <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
                  </svg>
                  <span className="text-xs font-semibold text-blue-600 hidden sm:inline">Syncing…</span>
                </div>
              )}
              {pendingCount > 0 && !syncing && (
                <button
                  onClick={() => setOfflineDrawerOpen(true)}
                  className={`flex items-center gap-1.5 px-2 py-1 rounded-full border text-xs font-semibold transition-colors
                    ${pendingCount >= OFFLINE_LIMIT
                      ? 'bg-red-100 border-red-300 text-red-700 hover:bg-red-200'
                      : pendingCount >= OFFLINE_LIMIT - 1
                        ? 'bg-amber-100 border-amber-300 text-amber-700 hover:bg-amber-200'
                        : 'bg-slate-100 border-slate-200 text-slate-600 hover:bg-slate-200'}`}
                  title="View offline invoices"
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 0 0 4.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 0 1-15.357-2m15.357 2H15"/>
                  </svg>
                  <span className="hidden sm:inline">{pendingCount} pending</span>
                  <span className="sm:hidden">{pendingCount}</span>
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5 md:gap-3">
              <InstallPWA />
              {/* Tutorial button */}
              <button
                onClick={() => { setActiveVideo(TUTORIALS[0]); setTutorialOpen(true); }}
                title="Video Tutorials"
                className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors"
                style={{ backgroundColor: '#ef4444', color: '#fff' }}
                onMouseEnter={e => e.currentTarget.style.backgroundColor = '#dc2626'}
                onMouseLeave={e => e.currentTarget.style.backgroundColor = '#ef4444'}
              >
                <svg className="w-4 h-4" fill="currentColor" viewBox="0 0 24 24">
                  <path d="M19.615 3.184c-3.604-.246-11.631-.245-15.23 0C.488 3.45.029 5.804 0 12c.029 6.185.484 8.549 4.385 8.816 3.6.245 11.626.246 15.23 0C23.512 20.55 23.971 18.196 24 12c-.029-6.185-.484-8.549-4.385-8.816zM9 16V8l8 4-8 4z"/>
                </svg>
                <span className="hidden sm:inline">Tutorials</span>
              </button>
              {/* Manual sync button */}
              {isOnline && (
                <button
                  onClick={runSync}
                  disabled={syncing}
                  title="Sync all data"
                  className="p-2 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#252525] rounded-xl transition-colors disabled:opacity-40">
                  <svg className={`w-5 h-5 ${syncing ? 'animate-spin' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 4v5h.582m15.356 2A8.001 8.001 0 0 0 4.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 0 1-15.357-2m15.357 2H15"/>
                  </svg>
                </button>
              )}
              {/* Theme switch */}
              <button
                type="button"
                role="switch"
                aria-checked={dark}
                aria-label="Dark mode"
                onClick={() => setTheme(dark ? 'light' : 'dark')}
                className={`relative w-14 h-7 shrink-0 rounded-full transition-colors ${dark ? 'bg-blue-600' : 'bg-slate-300'}`}
                title={dark ? 'Switch to light mode' : 'Switch to dark mode'}>
                <span className={`absolute top-0.5 left-0.5 w-6 h-6 rounded-full flex items-center justify-center shadow transition-transform ${dark ? 'translate-x-7' : ''}`}
                  style={{ backgroundColor: '#fff', color: dark ? '#2563eb' : '#f59e0b' }}>
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    {dark ? (
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 12.79A9 9 0 1111.21 3 7 7 0 0021 12.79z"/>
                    ) : (
                      <>
                        <circle cx="12" cy="12" r="5" strokeWidth={2}/>
                        <path strokeLinecap="round" strokeWidth={2} d="M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42"/>
                      </>
                    )}
                  </svg>
                </span>
              </button>
              <button onClick={() => setOfflineDrawerOpen(true)} title="Offline invoices"
                className="relative p-2 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#252525] rounded-xl transition-colors">
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2m-6 9l2 2 4-4"/>
                </svg>
                {pendingCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-amber-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center leading-none">
                    {pendingCount > 9 ? '9+' : pendingCount}
                  </span>
                )}
              </button>
              {lowStockCount > 0 && (
                <button onClick={() => navigate('/products?low_stock=true')}
                  title={`${lowStockCount} product${lowStockCount !== 1 ? 's' : ''} below alert level`}
                  className="relative p-2 text-amber-500 hover:text-amber-600 hover:bg-amber-50 dark:hover:bg-[#252525] rounded-xl transition-colors">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/>
                  </svg>
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-amber-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center leading-none">
                    {lowStockCount > 9 ? '9+' : lowStockCount}
                  </span>
                </button>
              )}
              <button onClick={() => setNotifOpen(o => !o)}
                className="relative p-2 text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 hover:bg-slate-100 dark:hover:bg-[#252525] rounded-xl transition-colors">
                {Icons.bell}
                {notifCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 w-4 h-4 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center leading-none">
                    {notifCount > 9 ? '9+' : notifCount}
                  </span>
                )}
              </button>
              <div className="w-px h-6 bg-slate-200 dark:bg-[#2a2a2a] hidden sm:block" />
              <div className="flex items-center gap-2 pl-1">
                <div className={`w-8 h-8 rounded-full ${roleColor[role] || 'bg-slate-500'} flex items-center justify-center text-white font-bold text-sm shrink-0`}>
                  {user?.name?.[0]?.toUpperCase() || 'U'}
                </div>
                <div className="text-sm leading-tight hidden sm:block">
                  <p className="font-semibold text-slate-700 dark:text-slate-200">{user?.name}</p>
                  <p className="text-xs text-slate-400 dark:text-slate-500 capitalize">{role}</p>
                </div>
              </div>
              <button onClick={handleLogout}
                className="flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-red-600 hover:bg-red-500 active:bg-red-700 rounded-xl transition-colors shadow-sm">
                {Icons.logout}
                <span className="hidden sm:inline">{t('btn.logout')}</span>
              </button>
            </div>
          </header>
        )}

        {/* Tutorial Modal */}
        {tutorialOpen && createPortal(
          <div
            className="fixed inset-0 z-[9999] flex items-center justify-center p-3"
            style={{ backgroundColor: 'rgba(0,0,0,0.88)', backdropFilter: 'blur(8px)' }}
            onClick={() => setTutorialOpen(false)}
          >
            <div
              className="w-full max-w-6xl rounded-2xl overflow-hidden shadow-2xl flex flex-col"
              style={{ backgroundColor: theme === 'dark' ? '#1f2937' : '#fff', maxHeight: '90vh' }}
              onClick={e => e.stopPropagation()}
            >
              {/* Modal header */}
              <div className="flex items-center justify-between px-5 py-3 border-b"
                style={{ borderColor: theme === 'dark' ? '#374151' : '#e2e8f0' }}>
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-red-500 flex items-center justify-center">
                    <svg className="w-4 h-4 text-white" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M19.615 3.184c-3.604-.246-11.631-.245-15.23 0C.488 3.45.029 5.804 0 12c.029 6.185.484 8.549 4.385 8.816 3.6.245 11.626.246 15.23 0C23.512 20.55 23.971 18.196 24 12c-.029-6.185-.484-8.549-4.385-8.816zM9 16V8l8 4-8 4z"/>
                    </svg>
                  </div>
                  <div>
                    <p className="font-bold text-sm" style={{ color: theme === 'dark' ? '#f1f5f9' : '#1e293b' }}>
                      Video Tutorials · <span className="font-normal text-blue-400">වීඩියෝ නිබන්ධන</span>
                    </p>
                    <p className="text-xs" style={{ color: theme === 'dark' ? '#94a3b8' : '#64748b' }}>
                      {activeVideo.title} · {activeVideo.si_title}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setTutorialOpen(false)}
                  className="w-8 h-8 rounded-full flex items-center justify-center transition-colors"
                  style={{ backgroundColor: theme === 'dark' ? '#374151' : '#f1f5f9' }}
                >
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"
                    style={{ color: theme === 'dark' ? '#9ca3af' : '#475569' }}>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12"/>
                  </svg>
                </button>
              </div>

              {/* Body: list + player */}
              <div className="flex flex-1 min-h-0 overflow-hidden">
                {/* Left: video list */}
                <div className="w-72 shrink-0 border-r overflow-y-auto flex flex-col gap-1 p-2"
                  style={{ borderColor: theme === 'dark' ? '#374151' : '#e2e8f0', backgroundColor: theme === 'dark' ? '#111827' : '#f8fafc' }}>
                  {TUTORIALS.map((v, i) => {
                    const isActive = activeVideo.id === v.id;
                    return (
                      <button
                        key={i}
                        onClick={() => setActiveVideo(v)}
                        className="w-full flex items-center gap-3 rounded-xl px-3 py-3 text-left transition-all"
                        style={{
                          backgroundColor: isActive
                            ? (theme === 'dark' ? '#1d4ed8' : '#eff6ff')
                            : 'transparent',
                          border: isActive ? '1px solid #3b82f6' : '1px solid transparent',
                        }}
                      >
                        <div className="w-8 h-8 rounded-lg flex items-center justify-center shrink-0"
                          style={{ backgroundColor: v.id ? '#ef4444' : (theme === 'dark' ? '#374151' : '#e2e8f0') }}>
                          <svg className="w-3.5 h-3.5 ml-0.5" fill="currentColor" viewBox="0 0 24 24"
                            style={{ color: '#fff' }}>
                            <path d="M8 5v14l11-7z"/>
                          </svg>
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-xs font-semibold truncate" style={{ color: isActive ? '#3b82f6' : (theme === 'dark' ? '#f1f5f9' : '#1e293b') }}>{v.title}</p>
                          <p className="text-[10px] truncate" style={{ color: theme === 'dark' ? '#9ca3af' : '#64748b' }}>{v.si_title}</p>
                        </div>
                      </button>
                    );
                  })}
                </div>

                {/* Right: player */}
                <div className="flex-1 flex flex-col p-3" style={{ backgroundColor: theme === 'dark' ? '#111827' : '#f1f5f9' }}>
                  <div className="relative flex-1 rounded-xl overflow-hidden" style={{ aspectRatio: '16/9' }}>
                    {activeVideo.id ? (
                      <iframe
                        key={activeVideo.id}
                        src={`https://www.youtube.com/embed/${activeVideo.id}?autoplay=1&rel=0`}
                        title={activeVideo.title}
                        className="absolute inset-0 w-full h-full border-0"
                        allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                        allowFullScreen
                      />
                    ) : (
                      <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                        <div className="w-16 h-16 rounded-full bg-white/10 flex items-center justify-center">
                          <svg className="w-8 h-8 text-white/50" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M15 10l4.553-2.069A1 1 0 0121 8.82v6.36a1 1 0 01-1.447.894L15 14M3 8a2 2 0 012-2h8a2 2 0 012 2v8a2 2 0 01-2 2H5a2 2 0 01-2-2V8z"/>
                          </svg>
                        </div>
                        <p className="text-white font-semibold">Coming Soon</p>
                        <p className="text-white/50 text-sm">This tutorial is being prepared</p>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

        {/* Route-change progress bar */}
        {navigation.state !== 'idle' && (
          <div className="fixed top-0 left-0 right-0 z-[9999] h-0.5 overflow-hidden">
            <div className="h-full bg-blue-500 animate-route-progress" />
          </div>
        )}

        <main className={`flex-1 min-h-0 flex flex-col relative ${isPOS ? 'overflow-hidden' : 'overflow-y-auto'}`}>
          {/* Floating offline badge for POS page (no header shown there) */}
          {isPOS && !isOnline && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-red-500 text-white text-xs font-bold shadow-lg pointer-events-none select-none">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
              Offline Mode
            </div>
          )}
          {isPOS && isOnline && syncing && (
            <div className="absolute top-3 left-1/2 -translate-x-1/2 z-50 flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-blue-500 text-white text-xs font-bold shadow-lg pointer-events-none select-none">
              <svg className="w-3 h-3 animate-spin" fill="none" viewBox="0 0 24 24">
                <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"/>
                <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8v8z"/>
              </svg>
              Syncing…
            </div>
          )}
          <Outlet />

          {/* Floating cart — visible on all pages except POS when cart has items */}
          {!isPOS && posCartCount > 0 && (
            <button
              onClick={() => navigate('/sales/create')}
              title={`Resume cart (${posCartCount} item${posCartCount !== 1 ? 's' : ''})`}
              className="fixed bottom-6 right-6 z-[900] w-14 h-14 bg-blue-600 hover:bg-blue-700 active:scale-95 text-white rounded-full shadow-2xl shadow-blue-600/40 flex items-center justify-center transition-all duration-150 hover:scale-110 print:hidden">
              <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M3 3h2l.4 2M7 13h10l4-8H5.4M7 13L5.4 5M7 13l-2.293 2.293c-.63.63-.184 1.707.707 1.707H17m0 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4zm-8 2a2 2 0 1 0 0 4 2 2 0 0 0 0-4z"/>
              </svg>
              <span className="absolute -top-1.5 -right-1.5 min-w-[22px] h-[22px] px-1 bg-red-500 text-white text-[11px] font-bold rounded-full flex items-center justify-center leading-none shadow">
                {posCartCount > 99 ? '99+' : posCartCount}
              </span>
            </button>
          )}
        </main>
      </div>

      <NotificationDrawer open={notifOpen} onClose={() => setNotifOpen(false)} />

      <OfflineInvoicesDrawer
        open={offlineDrawerOpen}
        onClose={() => setOfflineDrawerOpen(false)}
        onSync={runSync}
        syncing={syncing}
        settings={layoutSettings}
        user={user}
      />

      <SyncBlocker pendingCount={pendingCount} onSync={runSync} syncing={syncing} />
    </div>
    </DailyConnectionGate>
  );
}
