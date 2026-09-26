import { FormEvent, ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  ChartNoAxesCombined,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Globe2,
  Languages,
  LayoutDashboard,
  Link2,
  LogOut,
  Monitor,
  Moon,
  Pencil,
  Plus,
  RefreshCcw,
  Route as RouteIcon,
  Save,
  Search,
  Server,
  ShieldCheck,
  Sun,
  Trash2,
  UserRound,
  Wifi,
  X,
  XCircle
} from 'lucide-react';
import {
  ActivityObjectType,
  ActivityRecord,
  AdminUser,
  ApiError,
  DesktopRecord,
  OverviewResponse,
  Route,
  RouteInput,
  TrafficRange,
  WebAppRecord,
  api
} from './lib/api';
import { Locale, ThemeMode, TranslationKey, Translator, isLocale, isThemeMode, makeTranslator } from './lib/i18n';

type LoadState = 'loading' | 'ready' | 'anonymous';
type View = 'analytics' | 'overview' | 'desktops' | 'webapps' | 'admins' | 'activity';
type RouteMode = 'service' | 'host';
type EffectiveTheme = 'light' | 'dark';
type AdminUserStatus = 'active' | 'disabled';

type RouteForm = {
  id?: string;
  mode: RouteMode;
  serviceName: string;
  publicHost: string;
  targetUrl: string;
  tokenId: string;
  active: boolean;
};

type AdminUserForm = {
  id?: string;
  username: string;
  password: string;
  status: AdminUserStatus;
};

const localeStorageKey = 'tunnel-hub-locale';
const themeStorageKey = 'tunnel-hub-theme-mode';

const emptyRoute = (tokenId = ''): RouteForm => ({
  mode: 'service',
  serviceName: '',
  publicHost: '',
  targetUrl: 'http://127.0.0.1:3000',
  tokenId,
  active: true
});

const emptyAdminUserForm = (): AdminUserForm => ({
  username: '',
  password: '',
  status: 'active'
});

const emptyOverview = (range: TrafficRange): OverviewResponse => ({
  range,
  desktopConnectionCount: 0,
  webAppCount: 0,
  totalTrafficBytes: 0,
  resources: {
    totalDesktops: 0,
    onlineDesktops: 0,
    totalWebApps: 0,
    activeWebApps: 0,
    activeStreams: 0,
    totalStreams: 0
  },
  traffic: []
});

export function App() {
  const [locale, setLocale] = useState<Locale>(initialLocale);
  const [themeMode, setThemeMode] = useState<ThemeMode>(initialThemeMode);
  const [effectiveTheme, setEffectiveTheme] = useState<EffectiveTheme>(() => resolveTheme(themeMode));
  const [loadState, setLoadState] = useState<LoadState>('loading');
  const [username, setUsername] = useState('');
  const t = useMemo(() => makeTranslator(locale), [locale]);

  useEffect(() => {
    document.documentElement.lang = locale;
    writeStorage(localeStorageKey, locale);
  }, [locale]);

  useEffect(() => {
    writeStorage(themeStorageKey, themeMode);
    const applyTheme = () => {
      const nextTheme = resolveTheme(themeMode);
      setEffectiveTheme(nextTheme);
      document.documentElement.dataset.theme = nextTheme;
      document.documentElement.dataset.themeMode = themeMode;
    };
    applyTheme();

    if (themeMode !== 'system' || typeof window.matchMedia !== 'function') {
      return undefined;
    }

    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener?.('change', applyTheme);
    return () => media.removeEventListener?.('change', applyTheme);
  }, [themeMode]);

  useEffect(() => {
    api
      .me()
      .then((me) => {
        setUsername(me.username);
        setLoadState('ready');
      })
      .catch(() => setLoadState('anonymous'));
  }, []);

  if (loadState === 'loading') {
    return <div className="boot">{t('appName')}</div>;
  }

  if (loadState === 'anonymous') {
    return (
      <Login
        t={t}
        onLogin={(name) => {
          setUsername(name);
          setLoadState('ready');
        }}
      />
    );
  }

  return (
    <Dashboard
      effectiveTheme={effectiveTheme}
      locale={locale}
      setLocale={setLocale}
      setThemeMode={setThemeMode}
      t={t}
      themeMode={themeMode}
      username={username}
      onLogout={() => {
        setUsername('');
        setLoadState('anonymous');
      }}
    />
  );
}

function Login({ t, onLogin }: { t: Translator; onLogin: (username: string) => void }) {
  const [username, setUsername] = useState('admin');
  const [password, setPassword] = useState('admin');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      const response = await api.login(username, password);
      onLogin(response.username);
    } catch (err) {
      setError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="login-shell">
      <form className="login-panel" onSubmit={submit}>
        <div className="login-mark">
          <ShieldCheck size={24} />
        </div>
        <div>
          <h1>{t('appName')}</h1>
          <p>{t('managementEntry')}</p>
        </div>
        <label>
          {t('username')}
          <input value={username} onChange={(event) => setUsername(event.target.value)} />
        </label>
        <label>
          {t('password')}
          <input
            type="password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {error ? <p className="error-line">{error}</p> : null}
        <button className="primary wide" type="submit" disabled={busy}>
          <ShieldCheck size={16} />
          {busy ? t('loggingIn') : t('login')}
        </button>
      </form>
    </main>
  );
}

function Dashboard({
  effectiveTheme,
  locale,
  setLocale,
  setThemeMode,
  t,
  themeMode,
  username,
  onLogout
}: {
  effectiveTheme: EffectiveTheme;
  locale: Locale;
  setLocale: (locale: Locale) => void;
  setThemeMode: (mode: ThemeMode) => void;
  t: Translator;
  themeMode: ThemeMode;
  username: string;
  onLogout: () => void;
}) {
  const [view, setViewState] = useState<View>(() => viewFromPath(currentPath()));
  const [overviewRange, setOverviewRange] = useState<TrafficRange>('hour');
  const [overview, setOverview] = useState<OverviewResponse>(() => emptyOverview('hour'));
  const [desktops, setDesktops] = useState<DesktopRecord[]>([]);
  const [webapps, setWebapps] = useState<WebAppRecord[]>([]);
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [activityFilter, setActivityFilter] = useState<ActivityObjectType>('all');
  const [activityQuery, setActivityQuery] = useState('');
  const [activityItems, setActivityItems] = useState<ActivityRecord[]>([]);
  const [routeForm, setRouteForm] = useState<RouteForm>(emptyRoute());
  const [adminUserForm, setAdminUserForm] = useState<AdminUserForm>(emptyAdminUserForm());
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const navigate = useCallback((next: View) => {
    setViewState(next);
    const path = viewPath(next);
    if (currentPath() !== path) {
      window.history.pushState({ view: next }, '', path);
    }
  }, []);

  useEffect(() => {
    const path = viewPath(viewFromPath(currentPath()));
    if (currentPath() !== path) {
      window.history.replaceState({ view: viewFromPath(path) }, '', path);
    }
    const onPopState = () => {
      const next = viewFromPath(currentPath());
      setViewState(next);
      const normalized = viewPath(next);
      if (currentPath() !== normalized) {
        window.history.replaceState({ view: next }, '', normalized);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const refresh = useCallback(async () => {
    setError('');
    try {
      const [nextOverview, nextDesktops, nextWebapps, nextAdminUsers, nextActivity] = await Promise.all([
        api.overview(overviewRange),
        api.desktops(),
        api.webapps(),
        api.adminUsers(),
        api.activity(activityFilter, activityQuery)
      ]);
      setOverview(nextOverview ?? emptyOverview(overviewRange));
      setDesktops(nextDesktops ?? []);
      setWebapps(nextWebapps ?? []);
      setAdminUsers(nextAdminUsers ?? []);
      setActivityItems(nextActivity ?? []);
    } catch (err) {
      setError(errorMessage(err, t));
    }
  }, [activityFilter, activityQuery, overviewRange, t]);

  useEffect(() => {
    refresh();
    const timer = window.setInterval(refresh, 5000);
    return () => window.clearInterval(timer);
  }, [refresh]);

  const activeDesktops = useMemo(() => desktops.filter((desktop) => desktop.tokenActive), [desktops]);

  useEffect(() => {
    if (!routeForm.tokenId && activeDesktops.length > 0) {
      setRouteForm((current) => ({ ...current, tokenId: activeDesktops[0].tokenId }));
    }
  }, [activeDesktops, routeForm.tokenId]);

  async function saveRoute(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      if (!routeForm.tokenId) {
        throw new Error(t('errorChooseDesktopAgent'));
      }
      const input: RouteInput = {
        publicHost: routeForm.publicHost.trim(),
        targetUrl: routeForm.targetUrl.trim(),
        tokenId: routeForm.tokenId,
        active: routeForm.active
      };
      if (routeForm.id) {
        await api.updateRoute(routeForm.id, input);
        setNotice(t('webAppSaved'));
      } else if (routeForm.mode === 'service') {
        if (!routeForm.serviceName.trim()) {
          throw new Error(t('errorEnterServiceName'));
        }
        await api.publishService(routeForm.serviceName.trim(), {
          targetUrl: routeForm.targetUrl.trim(),
          tokenId: routeForm.tokenId,
          active: routeForm.active
        });
        setNotice(t('webAppPublished'));
      } else {
        if (!routeForm.publicHost.trim()) {
          throw new Error(t('errorEnterPublicHost'));
        }
        await api.createRoute(input);
        setNotice(t('webAppAdded'));
      }
      setRouteForm(emptyRoute(activeDesktops[0]?.tokenId ?? routeForm.tokenId));
      navigate('webapps');
      await refresh();
    } catch (err) {
      setError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function removeRoute(route: Route) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.deleteRoute(route.id);
      setNotice(t('webAppDeleted'));
      await refresh();
    } catch (err) {
      setError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  function editRoute(route: Route) {
    navigate('webapps');
    setRouteForm({
      id: route.id,
      mode: 'host',
      serviceName: '',
      publicHost: route.publicHost,
      targetUrl: route.targetUrl,
      tokenId: route.tokenId ?? '',
      active: route.active
    });
  }

  async function closeDesktopConnection(desktop: DesktopRecord) {
    if (!desktop.sessionId) {
      setError(t('noActiveSession'));
      return;
    }
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.closeSession(desktop.sessionId);
      setNotice(t('connectionClosed'));
      await refresh();
    } catch (err) {
      setError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function deactivateDesktop(desktop: DesktopRecord) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.deleteToken(desktop.tokenId);
      setNotice(t('deviceDeactivated'));
      await refresh();
    } catch (err) {
      setError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function saveAdminUser(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError('');
    setNotice('');
    try {
      const username = adminUserForm.username.trim();
      const password = adminUserForm.password.trim();
      if (!username) {
        throw new Error(t('errorEnterAdminUsername'));
      }
      if (!adminUserForm.id && !password) {
        throw new Error(t('errorEnterAdminPassword'));
      }
      if (adminUserForm.id) {
        await api.updateAdminUser(adminUserForm.id, {
          username,
          ...(password ? { password } : {}),
          status: adminUserForm.status
        });
        setNotice(t('adminUserUpdated'));
      } else {
        await api.createAdminUser({
          username,
          password,
          status: adminUserForm.status
        });
        setNotice(t('adminUserCreated'));
      }
      setAdminUserForm(emptyAdminUserForm());
      await refresh();
    } catch (err) {
      setError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  function editAdminUser(user: AdminUser) {
    navigate('admins');
    setAdminUserForm({
      id: user.id,
      username: user.username,
      password: '',
      status: user.status
    });
  }

  async function disableAdminUser(user: AdminUser) {
    setBusy(true);
    setError('');
    setNotice('');
    try {
      await api.disableAdminUser(user.id);
      setNotice(t('adminUserDisabled'));
      if (adminUserForm.id === user.id) {
        setAdminUserForm(emptyAdminUserForm());
      }
      await refresh();
    } catch (err) {
      setError(errorMessage(err, t));
    } finally {
      setBusy(false);
    }
  }

  async function logout() {
    await api.logout();
    onLogout();
  }

  return (
    <main className="app-shell" data-theme={effectiveTheme}>
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">
            <Wifi size={20} />
          </div>
          <div>
            <strong>{t('appName')}</strong>
            <span>{t('relayConsole')}</span>
          </div>
        </div>
        <nav aria-label="Main">
          <NavButton active={view === 'overview'} icon={<LayoutDashboard size={16} />} onClick={() => navigate('overview')}>
            {t('navOverview')}
          </NavButton>
          <NavButton active={view === 'analytics'} icon={<ChartNoAxesCombined size={16} />} onClick={() => navigate('analytics')}>
            {t('navAnalytics')}
          </NavButton>
          <NavButton active={view === 'desktops'} icon={<Server size={16} />} onClick={() => navigate('desktops')}>
            {t('navDesktops')}
          </NavButton>
          <NavButton active={view === 'webapps'} icon={<Globe2 size={16} />} onClick={() => navigate('webapps')}>
            {t('navWebApps')}
          </NavButton>
          <NavButton active={view === 'activity'} icon={<Activity size={16} />} onClick={() => navigate('activity')}>
            {t('navActivity')}
          </NavButton>
        </nav>
        <UserMenu
          locale={locale}
          setLocale={setLocale}
          setThemeMode={setThemeMode}
          t={t}
          themeMode={themeMode}
          username={username}
          onAdmins={() => navigate('admins')}
          onLogout={logout}
        />
      </aside>

      <section className="workspace">
        <header className="topbar">
          <div>
            <h1>{viewTitle(view, t)}</h1>
            {view === 'overview' || view === 'analytics' ? <p className="page-subtitle">{t(view === 'analytics' ? 'analyticsSubtitle' : 'dashboardSubtitle')}</p> : null}
          </div>
          <div className="topbar-actions">
            <button className="icon" onClick={refresh} title={t('refresh')} aria-label={t('refresh')}>
              <RefreshCcw size={16} />
            </button>
          </div>
        </header>

        {error ? <div className="alert error">{error}</div> : null}
        {notice ? <div className="alert success">{notice}</div> : null}

        {view === 'overview' ? (
          <OverviewView
            desktops={desktops}
            onNavigate={navigate}
            locale={locale}
            overview={overview}
            range={overviewRange}
            setRange={setOverviewRange}
            t={t}
            recentActivity={activityItems}
            webapps={webapps}
            onEditRoute={editRoute}
          />
        ) : null}

        {view === 'analytics' ? (
          <AnalyticsView overview={overview} range={overviewRange} setRange={setOverviewRange}
            desktops={desktops} webapps={webapps} locale={locale} t={t} />
        ) : null}

        {view === 'desktops' ? (
          <DesktopsView
            busy={busy}
            desktops={desktops}
            locale={locale}
            t={t}
            onClose={closeDesktopConnection}
            onDeactivate={deactivateDesktop}
          />
        ) : null}

        {view === 'webapps' ? (
          <WebAppsView
            busy={busy}
            desktopOptions={activeDesktops}
            routeForm={routeForm}
            setRouteForm={setRouteForm}
            t={t}
            webapps={webapps}
            locale={locale}
            onDelete={removeRoute}
            onEdit={editRoute}
            onSave={saveRoute}
          />
        ) : null}

        {view === 'admins' ? (
          <AdminUsersView
            adminForm={adminUserForm}
            adminUsers={adminUsers}
            busy={busy}
            locale={locale}
            setAdminForm={setAdminUserForm}
            t={t}
            onCancel={() => setAdminUserForm(emptyAdminUserForm())}
            onDisable={disableAdminUser}
            onEdit={editAdminUser}
            onSave={saveAdminUser}
          />
        ) : null}

        {view === 'activity' ? (
          <ActivityView
            filter={activityFilter}
            items={activityItems}
            locale={locale}
            query={activityQuery}
            setFilter={setActivityFilter}
            setQuery={setActivityQuery}
            t={t}
          />
        ) : null}
      </section>
    </main>
  );
}

function UserMenu({
  locale,
  setLocale,
  setThemeMode,
  t,
  themeMode,
  username,
  onAdmins,
  onLogout
}: {
  locale: Locale;
  setLocale: (locale: Locale) => void;
  setThemeMode: (mode: ThemeMode) => void;
  t: Translator;
  themeMode: ThemeMode;
  username: string;
  onAdmins: () => void;
  onLogout: () => void;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className="user-menu">
      <button
        aria-expanded={open}
        aria-haspopup="menu"
        className="user-trigger"
        onClick={() => setOpen((current) => !current)}
      >
        <UserRound size={16} />
        <span>{username}</span>
        <ChevronDown size={15} />
      </button>
      {open ? (
        <div className="user-popover" role="menu">
          <button
            className="menu-command"
            role="menuitem"
            onClick={() => {
              onAdmins();
              setOpen(false);
            }}
          >
            <ShieldCheck size={16} />
            {t('adminUsers')}
          </button>
          <div className="menu-group">
            <span>
              <Languages size={15} />
              {t('language')}
            </span>
            <div className="menu-segmented">
              <button className={locale === 'zh-CN' ? 'active' : ''} onClick={() => setLocale('zh-CN')}>
                中文
              </button>
              <button className={locale === 'en-US' ? 'active' : ''} onClick={() => setLocale('en-US')}>
                EN
              </button>
            </div>
          </div>
          <div className="menu-group">
            <span>
              {themeMode === 'dark' ? <Moon size={15} /> : themeMode === 'light' ? <Sun size={15} /> : <Monitor size={15} />}
              {t('theme')}
            </span>
            <div className="menu-segmented three">
              <button className={themeMode === 'light' ? 'active' : ''} onClick={() => setThemeMode('light')}>
                {t('light')}
              </button>
              <button className={themeMode === 'dark' ? 'active' : ''} onClick={() => setThemeMode('dark')}>
                {t('dark')}
              </button>
              <button className={themeMode === 'system' ? 'active' : ''} onClick={() => setThemeMode('system')}>
                {t('system')}
              </button>
            </div>
          </div>
          <button className="menu-command danger" role="menuitem" onClick={onLogout}>
            <LogOut size={16} />
            {t('logout')}
          </button>
        </div>
      ) : null}
    </div>
  );
}

function OverviewView({
  desktops, locale, overview, range, recentActivity, setRange, t, webapps, onEditRoute, onNavigate
}: {
  desktops: DesktopRecord[];
  locale: Locale;
  overview: OverviewResponse;
  range: TrafficRange;
  recentActivity: ActivityRecord[];
  setRange: (range: TrafficRange) => void;
  t: Translator;
  webapps: WebAppRecord[];
  onEditRoute: (route: Route) => void;
  onNavigate: (view: View) => void;
}) {
  const inbound = overview.traffic.reduce((sum, point) => sum + point.bytesIn, 0);
  const outbound = overview.traffic.reduce((sum, point) => sum + point.bytesOut, 0);
  const peak = overview.traffic.reduce<OverviewResponse['traffic'][number] | undefined>(
    (best, point) => !best || point.totalBytes > best.totalBytes ? point : best, undefined);
  const online = desktops.filter((desktop) => desktop.online).length;
  const enabled = webapps.filter((app) => app.active).length;
  const topApps = [...webapps].sort((a, b) =>
    (b.traffic.bytesIn + b.traffic.bytesOut) - (a.traffic.bytesIn + a.traffic.bytesOut)).slice(0, 5);
  const largestTraffic = Math.max(...topApps.map((app) => app.traffic.bytesIn + app.traffic.bytesOut), 1);
  const periodLabel = t(range === 'hour' ? 'last24Hours' : range === 'day' ? 'last30Days' : 'last12Months');
  const count = (value: number) => new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value);

  return (
    <div className="dashboard">
      <section className="status-grid dashboard-metrics" aria-label={t('resourceOverview')}>
        <MetricTile icon={<Monitor size={16} />} label={t('onlineDesktops')} value={count(online)}
          detail={`${t('registeredDevices')} · ${count(desktops.length)}`} tone={online ? 'good' : undefined} />
        <MetricTile icon={<Globe2 size={16} />} label={t('activeWebApps')} value={count(enabled)}
          detail={`${t('totalWebApps')} · ${count(webapps.length)}`} />
        <MetricTile icon={<Activity size={16} />} label={t('totalTraffic')} value={formatBytes(overview.totalTrafficBytes)} detail={t('allTime')} />
        <MetricTile icon={<RouteIcon size={16} />} label={t('activeStreams')} value={count(overview.resources.activeStreams)} detail={t('currentState')} />
        <MetricTile icon={<Link2 size={16} />} label={t('totalStreams')} value={count(overview.resources.totalStreams)} detail={t('processLifetime')} />
        <MetricTile icon={<Server size={16} />} label={t('requestTotal')}
          value={count(webapps.reduce((sum, app) => sum + app.requestCount, 0))} detail={t('navWebApps')} />
      </section>

      <div className="dashboard-main-grid">
        <section className="panel dashboard-traffic">
          <div className="panel-title spread">
            <div><h2>{t('trafficTrend')}</h2><p className="panel-caption">{periodLabel} · {t('utcBuckets')}</p></div>
            <SegmentedRange value={range} onChange={setRange} t={t} />
          </div>
          <div className="traffic-totals">
            <div><span>{t('periodTraffic')}</span><strong>{formatBytes(inbound + outbound)}</strong></div>
            <div><span className="legend-in">{t('inbound')}</span><strong>{formatBytes(inbound)}</strong></div>
            <div><span className="legend-out">{t('outbound')}</span><strong>{formatBytes(outbound)}</strong></div>
            <div><span>{t('peakBucket')}</span><strong>{formatBytes(peak?.totalBytes ?? 0)}</strong></div>
          </div>
          <TrafficChart points={overview.traffic} t={t} />
        </section>
        <section className="panel">
          <PanelTitle icon={<CheckCircle2 size={16} />} title={t('resourceHealth')} />
          <ResourceMeter label={t('onlineRate')} value={online} total={desktops.length} t={t} />
          <ResourceMeter label={t('enabledRate')} value={enabled} total={webapps.length} t={t} />
          <div className="connection-summary">
            <span>{t('connectionSummary')}</span>
            <strong>{overview.recentIdentity || overview.recentDevice || t('none')}</strong>
            <small>{overview.recentConnectionAt ? formatTime(overview.recentConnectionAt, locale) : t('never')}</small>
          </div>
        </section>
      </div>

      <div className="dashboard-bottom-grid">
        <section className="panel">
          <div className="panel-title spread">
            <div><h2>{t('trafficRanking')}</h2><p className="panel-caption">{t('trafficRankingHint')}</p></div>
            <button className="dashboard-link" title={t('viewAll')} aria-label={t('viewAll')} onClick={() => onNavigate('webapps')}><ChevronRight size={14} /></button>
          </div>
          {topApps.length ? <div className="ranking-list">{topApps.map((app, index) => {
            const bytes = app.traffic.bytesIn + app.traffic.bytesOut;
            return <button className="ranking-row" key={app.id} onClick={() => onEditRoute(app.route)}>
              <span className="rank-number">{String(index + 1).padStart(2, '0')}</span>
              <div className="rank-main"><strong>{app.name || app.publicHost}</strong><small>{app.publicHost}</small>
                <span className="rank-track"><span style={{ width: `${bytes / largestTraffic * 100}%` }} /></span>
              </div>
              <div className="rank-value"><strong>{formatBytes(bytes)}</strong><small>{formatTemplate(t('requestCount'), { count: count(app.requestCount) })}</small></div>
            </button>;
          })}</div> : <div className="empty">{t('noWebApps')}</div>}
        </section>
        <section className="panel">
          <div className="panel-title spread">
            <h2>{t('recentActivity')}</h2>
            <button className="dashboard-link" title={t('viewAll')} aria-label={t('viewAll')} onClick={() => onNavigate('activity')}><ChevronRight size={14} /></button>
          </div>
          {recentActivity.length ? <div className="dashboard-events">{recentActivity.slice(0, 5).map((item) =>
            <div className="dashboard-event" key={item.id}>
              <span className={`event-dot ${item.error || (item.statusCode ?? 0) >= 400 ? 'has-error' : ''}`} />
              <div><strong>{item.message}</strong><small>{activityFilterLabel(item.objectType, t)}{item.publicHost ? ` · ${item.publicHost}` : ''}</small></div>
              <time dateTime={item.createdAt}>{formatTime(item.createdAt, locale)}</time>
            </div>)}</div> : <div className="empty">{t('noActivity')}</div>}
        </section>
      </div>
    </div>
  );
}

function ResourceMeter({ label, value, total, t }: { label: string; value: number; total: number; t: Translator }) {
  const percentage = total > 0 ? Math.min(100, value / total * 100) : 0;
  return <div className="resource-meter">
    <div><span>{label}</span><strong>{total ? `${Math.round(percentage)}%` : '—'}</strong></div>
    <div className="resource-track" role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={percentage}
      aria-valuetext={total ? `${value} / ${total}` : t('noSamples')}><span style={{ width: `${percentage}%` }} /></div>
    <small>{total ? `${value} / ${total}` : t('noSamples')}</small>
  </div>;
}

function AnalyticsView({ overview, range, setRange, desktops, webapps, locale, t }: {
  overview: OverviewResponse;
  range: TrafficRange;
  setRange: (range: TrafficRange) => void;
  desktops: DesktopRecord[];
  webapps: WebAppRecord[];
  locale: Locale;
  t: Translator;
}) {
  const [resourceType, setResourceType] = useState<'desktop' | 'webapp'>('webapp');
  const [sortBy, setSortBy] = useState<'traffic' | 'requests'>('traffic');
  const [query, setQuery] = useState('');
  const [activeOnly, setActiveOnly] = useState(false);
  const points = overview.traffic;
  const inbound = points.reduce((sum, point) => sum + point.bytesIn, 0);
  const outbound = points.reduce((sum, point) => sum + point.bytesOut, 0);
  const total = inbound + outbound;
  const peak = points.reduce((maximum, point) => Math.max(maximum, point.totalBytes), 0);
  const nonzero = points.filter((point) => point.totalBytes > 0).length;
  const periodLabel = t(range === 'hour' ? 'last24Hours' : range === 'day' ? 'last30Days' : 'last12Months');
  const integer = (value: number) => new Intl.NumberFormat(locale).format(value);
  const percentage = (value: number, sum: number) => sum ? `${(value / sum * 100).toFixed(1)}%` : '—';
  const rows = resourceType === 'webapp'
    ? webapps.map((app) => ({ id: app.id, name: app.name || app.publicHost, host: app.publicHost, requests: app.requestCount, bytesIn: app.traffic.bytesIn, bytesOut: app.traffic.bytesOut }))
    : desktops.map((desktop) => ({ id: desktop.deviceId, name: desktopDisplayName(desktop), host: desktop.publicHost, requests: desktop.traffic.requestCount, bytesIn: desktop.traffic.bytesIn, bytesOut: desktop.traffic.bytesOut }));
  const allResourceBytes = rows.reduce((sum, row) => sum + row.bytesIn + row.bytesOut, 0);
  const rankedRows = rows.filter((row) => `${row.name} ${row.host}`.toLowerCase().includes(query.trim().toLowerCase()))
    .sort((a, b) => sortBy === 'traffic' ? (b.bytesIn + b.bytesOut) - (a.bytesIn + a.bytesOut) : b.requests - a.requests);
  const visiblePoints = [...points].filter((point) => !activeOnly || point.totalBytes > 0).reverse();

  return <div className="dashboard analytics">
    <section className="analytics-period" aria-label={t('periodScope')}>
      <div><strong>{periodLabel}</strong><span>{t('utcBuckets')}</span></div>
      <SegmentedRange value={range} onChange={setRange} t={t} />
    </section>
    <section className="status-grid dashboard-metrics analytics-metrics" aria-label={t('periodAnalysis')}>
      <MetricTile icon={<Activity size={16} />} label={t('periodTraffic')} value={formatBytes(total)} detail={periodLabel} />
      <MetricTile icon={<ChartNoAxesCombined size={16} />} label={t('averageBucket')} value={formatBytes(points.length ? total / points.length : 0)} detail={t('allBuckets')} />
      <MetricTile icon={<RouteIcon size={16} />} label={t('peakBucket')} value={formatBytes(peak)} detail={periodLabel} />
      <MetricTile icon={<CheckCircle2 size={16} />} label={t('nonzeroBuckets')} value={`${nonzero} / ${points.length}`} detail={t('allBuckets')} />
    </section>
    <div className="dashboard-main-grid">
      <section className="panel dashboard-traffic">
        <div className="panel-title spread"><h2>{t('trafficTrend')}</h2>
          <div className="analytics-legend"><span className="legend-in">{t('inbound')}</span><span className="legend-out">{t('outbound')}</span></div>
        </div>
        <TrafficChart points={points} t={t} />
        <p className="panel-caption">{t('bucketCount')}</p>
      </section>
      <section className="panel">
        <PanelTitle icon={<Activity size={16} />} title={t('trafficSplit')} />
        <div className="traffic-composition" role="img" aria-label={`${t('inbound')} ${percentage(inbound, total)}, ${t('outbound')} ${percentage(outbound, total)}`}>
          <span style={{ width: `${total ? inbound / total * 100 : 0}%` }} />
          <span style={{ width: `${total ? outbound / total * 100 : 0}%` }} />
        </div>
        <div className="composition-row"><span className="legend-in">{t('inbound')}</span><strong>{formatBytes(inbound)}</strong><small>{percentage(inbound, total)}</small></div>
        <div className="composition-row"><span className="legend-out">{t('outbound')}</span><strong>{formatBytes(outbound)}</strong><small>{percentage(outbound, total)}</small></div>
        {!total ? <p className="panel-caption">{t('noTraffic')}</p> : null}
      </section>
    </div>
    <section className="panel">
      <div className="panel-title spread">
        <div><h2>{t('resourceRanking')}</h2><p className="panel-caption">{t('rankingScope')}</p></div>
        <div className="analytics-controls">
          <div className="segmented" role="group" aria-label={t('rankingType')}>
            <button className={resourceType === 'webapp' ? 'active' : ''} onClick={() => setResourceType('webapp')}>{t('navWebApps')}</button>
            <button className={resourceType === 'desktop' ? 'active' : ''} onClick={() => setResourceType('desktop')}>{t('navDesktops')}</button>
          </div>
          <select aria-label={t('rankingSort')} value={sortBy} onChange={(event) => setSortBy(event.target.value as 'traffic' | 'requests')}>
            <option value="traffic">{t('sortTraffic')}</option><option value="requests">{t('sortRequests')}</option>
          </select>
        </div>
      </div>
      <SearchField label={t('rankingSearch')} value={query} onChange={setQuery} />
      <DataTable empty={t('noMatchingResources')}
        columns={[t('name'), t('requestNumber'), t('inbound'), t('outbound'), t('totalBytes'), t('trafficShare')]}
        rows={rankedRows.map((row) => [
          <div className="table-meta" key={row.id}><strong>{row.name}</strong><small>{row.host}</small></div>,
          integer(row.requests), formatBytes(row.bytesIn), formatBytes(row.bytesOut),
          formatBytes(row.bytesIn + row.bytesOut), percentage(row.bytesIn + row.bytesOut, allResourceBytes)
        ])} />
    </section>
    <section className="panel">
      <div className="panel-title spread"><h2>{t('bucketDetails')}</h2>
        <label className="toggle-row"><input type="checkbox" checked={activeOnly} onChange={(event) => setActiveOnly(event.target.checked)} />{t('activeBucketsOnly')}</label>
      </div>
      <DataTable empty={t('noTraffic')} columns={[t('bucketTime'), t('inbound'), t('outbound'), t('totalBytes'), t('trafficShare')]}
        rows={visiblePoints.map((point) => [
          <time key={point.bucket} dateTime={point.bucket}>{range === 'month' ? point.bucket.slice(0, 7) : point.bucket.slice(0, 16).replace('T', ' ')}</time>,
          formatBytes(point.bytesIn), formatBytes(point.bytesOut), formatBytes(point.totalBytes), percentage(point.totalBytes, total)
        ])} />
    </section>
  </div>;
}

function DesktopsView({
  busy,
  desktops,
  locale,
  t,
  onClose,
  onDeactivate
}: {
  busy: boolean;
  desktops: DesktopRecord[];
  locale: Locale;
  t: Translator;
  onClose: (desktop: DesktopRecord) => void;
  onDeactivate: (desktop: DesktopRecord) => void;
}) {
  const [query, setQuery] = useState('');
  const [selectedTokenId, setSelectedTokenId] = useState('');
  const lastDetailsTrigger = useRef<HTMLElement | null>(null);
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return desktops;
    }
    return desktops.filter((desktop) => desktopSearchText(desktop).includes(needle));
  }, [desktops, query]);
  const selectedDesktop = useMemo(
    () => desktops.find((desktop) => desktop.tokenId === selectedTokenId),
    [desktops, selectedTokenId]
  );
  const closeDetails = useCallback(() => {
    setSelectedTokenId('');
    window.setTimeout(() => lastDetailsTrigger.current?.focus(), 0);
  }, []);

  function openDetails(desktop: DesktopRecord, trigger: HTMLElement) {
    lastDetailsTrigger.current = trigger;
    setSelectedTokenId(desktop.tokenId);
  }

  useEffect(() => {
    if (!selectedDesktop) {
      return undefined;
    }
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        closeDetails();
      }
    };
    document.body.classList.add('dialog-open');
    document.addEventListener('keydown', closeOnEscape);
    return () => {
      document.body.classList.remove('dialog-open');
      document.removeEventListener('keydown', closeOnEscape);
    };
  }, [closeDetails, selectedDesktop]);

  return (
    <section className="stack desktops-view">
      <section className="panel desktop-filter-panel">
        <SearchField label={t('searchDesktops')} value={query} onChange={setQuery} />
      </section>

      {visible.length === 0 ? (
        <section className="panel">
          <div className="empty">{t('noDesktops')}</div>
        </section>
      ) : (
        <section className="desktop-grid" aria-label={t('navDesktops')}>
          {visible.map((desktop) => {
            const username = desktopUsername(desktop);
            const statusLabel = desktop.online ? t('online') : desktop.tokenActive ? t('offline') : t('disabled');
            const statusTone = desktop.online ? 'good' : desktop.tokenActive ? 'warn' : 'off';
            const cardStatus = desktop.online ? 'is-online' : desktop.tokenActive ? 'is-offline' : 'is-disabled';
            return (
              <article
                aria-haspopup="dialog"
                aria-label={`${username} · ${t('desktopDetails')}`}
                className={`desktop-card ${cardStatus}`}
                key={desktop.tokenId}
                role="button"
                tabIndex={0}
                onClick={(event) => openDetails(desktop, event.currentTarget)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' || event.key === ' ') {
                    event.preventDefault();
                    openDetails(desktop, event.currentTarget);
                  }
                }}
              >
                <header className="desktop-card-head">
                  <div className="desktop-user">
                    <span className="desktop-avatar" aria-hidden="true">
                      <UserRound size={17} />
                    </span>
                    <div>
                      <h2>{username}</h2>
                      {desktop.ownerEmail && desktop.ownerEmail !== username ? <small>{desktop.ownerEmail}</small> : null}
                    </div>
                  </div>
                  <StatusPill label={statusLabel} tone={statusTone} />
                </header>

                <div className="desktop-card-summary">
                  <div className="desktop-summary-row" title={desktop.publicHost}>
                    <Globe2 size={14} />
                    <span>{desktop.publicHost}</span>
                  </div>
                  <div className="desktop-summary-row" title={desktopConnectionIdentity(desktop)}>
                    <Monitor size={14} />
                    <span>{desktopConnectionIdentity(desktop)}</span>
                  </div>
                </div>

                <footer className="desktop-card-hint">
                  <small>
                    {t('lastConnected')}: {desktop.lastConnectedAt ? formatTime(desktop.lastConnectedAt, locale) : t('never')}
                  </small>
                  <ChevronRight aria-hidden="true" size={16} />
                </footer>
              </article>
            );
          })}
        </section>
      )}

      {selectedDesktop ? (
        <div
          className="dialog-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              closeDetails();
            }
          }}
        >
          <section
            aria-labelledby="desktop-dialog-title"
            aria-modal="true"
            className="desktop-dialog"
            role="dialog"
          >
            <header className="desktop-dialog-head">
              <div className="desktop-user desktop-dialog-user">
                <span className="desktop-avatar" aria-hidden="true">
                  <UserRound size={19} />
                </span>
                <div>
                  <span className="eyebrow">{t('desktopDetails')}</span>
                  <h2 id="desktop-dialog-title">{desktopUsername(selectedDesktop)}</h2>
                  {selectedDesktop.ownerEmail && selectedDesktop.ownerEmail !== desktopUsername(selectedDesktop) ? (
                    <small>{selectedDesktop.ownerEmail}</small>
                  ) : null}
                </div>
              </div>
              <div className="desktop-dialog-head-actions">
                <StatusPill
                  label={selectedDesktop.online ? t('online') : selectedDesktop.tokenActive ? t('offline') : t('disabled')}
                  tone={selectedDesktop.online ? 'good' : selectedDesktop.tokenActive ? 'warn' : 'off'}
                />
                <button
                  aria-label={t('close')}
                  autoFocus
                  className="icon"
                  title={t('close')}
                  onClick={closeDetails}
                >
                  <X size={16} />
                </button>
              </div>
            </header>

            <div className="desktop-dialog-grid">
              <section className="desktop-dialog-item desktop-dialog-domain">
                <span>{t('thirdLevelDomain')}</span>
                <div>
                  <a
                    href={selectedDesktop.publicUrl || publicURL(selectedDesktop.publicHost)}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {selectedDesktop.publicHost}
                  </a>
                  <button
                    aria-label={t('copyPublicUrl')}
                    className="inline-icon"
                    title={t('copyPublicUrl')}
                    onClick={() => copyText(selectedDesktop.publicUrl || publicURL(selectedDesktop.publicHost))}
                  >
                    <Link2 size={14} />
                  </button>
                </div>
              </section>

              <section className="desktop-dialog-item">
                <span>{t('connectionIdentity')}</span>
                <strong>{desktopConnectionIdentity(selectedDesktop)}</strong>
                <small>{selectedDesktop.deviceId}</small>
              </section>
              <section className="desktop-dialog-item">
                <span>{t('remoteAddress')}</span>
                <strong>{selectedDesktop.remoteAddr || t('none')}</strong>
              </section>
              <section className="desktop-dialog-item">
                <span>{t('currentSession')}</span>
                <strong>{selectedDesktop.sessionId ? shortID(selectedDesktop.sessionId) : t('noSession')}</strong>
              </section>
              <section className="desktop-dialog-item">
                <span>{t('lastConnected')}</span>
                <strong>{selectedDesktop.lastConnectedAt ? formatTime(selectedDesktop.lastConnectedAt, locale) : t('never')}</strong>
              </section>
              <section className="desktop-dialog-item">
                <span>{t('traffic')}</span>
                <TrafficMeta stats={selectedDesktop.traffic} t={t} />
              </section>
              <section className="desktop-dialog-item">
                <span>{t('webApp')}</span>
                <strong>{formatTemplate(t('webAppsCount'), { count: selectedDesktop.webAppCount })}</strong>
              </section>
            </div>

            <footer className="desktop-dialog-footer">
              <a
                className="ghost desktop-dialog-link"
                href={selectedDesktop.publicUrl || publicURL(selectedDesktop.publicHost)}
                target="_blank"
                rel="noreferrer"
              >
                <Globe2 size={15} />
                {t('publicUrl')}
              </a>
              <div className="desktop-dialog-actions">
                <button
                  aria-label={t('closeConnection')}
                  className="ghost desktop-action"
                  disabled={busy || !selectedDesktop.sessionId}
                  title={t('closeConnection')}
                  onClick={() => {
                    onClose(selectedDesktop);
                    closeDetails();
                  }}
                >
                  <XCircle size={15} />
                  {t('closeConnection')}
                </button>
                {selectedDesktop.tokenActive ? (
                  <button
                    aria-label={t('deactivateDevice')}
                    className="ghost desktop-action danger"
                    disabled={busy}
                    title={t('deactivateDevice')}
                    onClick={() => {
                      onDeactivate(selectedDesktop);
                      closeDetails();
                    }}
                  >
                    <Trash2 size={15} />
                    {t('deactivateDevice')}
                  </button>
                ) : null}
              </div>
            </footer>
          </section>
        </div>
      ) : null}
    </section>
  );
}

function WebAppsView({
  busy,
  desktopOptions,
  locale,
  routeForm,
  setRouteForm,
  t,
  webapps,
  onDelete,
  onEdit,
  onSave
}: {
  busy: boolean;
  desktopOptions: DesktopRecord[];
  locale: Locale;
  routeForm: RouteForm;
  setRouteForm: (updater: RouteForm | ((current: RouteForm) => RouteForm)) => void;
  t: Translator;
  webapps: WebAppRecord[];
  onDelete: (route: Route) => void;
  onEdit: (route: Route) => void;
  onSave: (event: FormEvent) => void;
}) {
  const [query, setQuery] = useState('');
  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) {
      return webapps;
    }
    return webapps.filter((webapp) => webappSearchText(webapp).includes(needle));
  }, [query, webapps]);

  return (
    <section className="stack">
      <section className="panel">
        <form className="deploy-form" onSubmit={onSave}>
          {!routeForm.id ? (
            <div className="segmented" role="group" aria-label={t('deployWebApp')}>
              <button
                type="button"
                className={routeForm.mode === 'service' ? 'active' : ''}
                onClick={() => setRouteForm((current) => ({ ...current, mode: 'service' }))}
              >
                {t('serviceName')}
              </button>
              <button
                type="button"
                className={routeForm.mode === 'host' ? 'active' : ''}
                onClick={() => setRouteForm((current) => ({ ...current, mode: 'host' }))}
              >
                {t('fullDomain')}
              </button>
            </div>
          ) : null}
          {routeForm.mode === 'service' && !routeForm.id ? (
            <label>
              {t('serviceName')}
              <input
                value={routeForm.serviceName}
                onChange={(event) =>
                  setRouteForm((current) => ({ ...current, serviceName: event.target.value }))
                }
                placeholder="auditor"
              />
            </label>
          ) : (
            <label>
              {t('publicDomain')}
              <input
                value={routeForm.publicHost}
                onChange={(event) =>
                  setRouteForm((current) => ({ ...current, publicHost: event.target.value }))
                }
                placeholder="app.example.com"
              />
            </label>
          )}
          <label>
            {t('localTarget')}
            <input
              value={routeForm.targetUrl}
              onChange={(event) => setRouteForm((current) => ({ ...current, targetUrl: event.target.value }))}
              placeholder="http://127.0.0.1:3000"
            />
          </label>
          <label>
            {t('navDesktops')}
            <select
              value={routeForm.tokenId}
              onChange={(event) => setRouteForm((current) => ({ ...current, tokenId: event.target.value }))}
            >
              <option value="">{t('selectDesktopAgent')}</option>
              {desktopOptions.map((desktop) => (
                <option value={desktop.tokenId} key={desktop.tokenId}>
                  {desktopDisplayName(desktop)}
                </option>
              ))}
            </select>
          </label>
          <label className="toggle-row">
            <input
              type="checkbox"
              checked={routeForm.active}
              onChange={(event) => setRouteForm((current) => ({ ...current, active: event.target.checked }))}
            />
            {t('enabled')}
          </label>
          <button className="primary icon-action" title={routeForm.id ? t('save') : t('deployWebApp')} aria-label={routeForm.id ? t('save') : t('deployWebApp')} disabled={busy || desktopOptions.length === 0}>
            {routeForm.id ? <Save size={16} /> : <Plus size={16} />}
          </button>
        </form>
      </section>

      <section className="panel">
        <PanelTitle icon={<Globe2 size={18} />} title={t('webAppList')} />
        <SearchField label={t('searchWebApps')} value={query} onChange={setQuery} />
        <WebAppsTable locale={locale} t={t} webapps={visible} onDelete={onDelete} onEdit={onEdit} />
      </section>
    </section>
  );
}

function AdminUsersView({
  adminForm,
  adminUsers,
  busy,
  locale,
  setAdminForm,
  t,
  onCancel,
  onDisable,
  onEdit,
  onSave
}: {
  adminForm: AdminUserForm;
  adminUsers: AdminUser[];
  busy: boolean;
  locale: Locale;
  setAdminForm: (updater: AdminUserForm | ((current: AdminUserForm) => AdminUserForm)) => void;
  t: Translator;
  onCancel: () => void;
  onDisable: (user: AdminUser) => void;
  onEdit: (user: AdminUser) => void;
  onSave: (event: FormEvent) => void;
}) {
  return (
    <section className="grid-two admin-layout">
      <section className="panel">
        <PanelTitle icon={<ShieldCheck size={18} />} title={adminForm.id ? t('editAdminUser') : t('createAdminUser')} />
        <form className="deploy-form compact-form" onSubmit={onSave}>
          <label>
            {t('username')}
            <input
              value={adminForm.username}
              onChange={(event) => setAdminForm((current) => ({ ...current, username: event.target.value }))}
              placeholder="admin"
            />
          </label>
          <label>
            {adminForm.id ? t('newPassword') : t('password')}
            <input
              type="password"
              value={adminForm.password}
              onChange={(event) => setAdminForm((current) => ({ ...current, password: event.target.value }))}
              placeholder={adminForm.id ? t('passwordOptional') : t('password')}
            />
          </label>
          <label>
            {t('status')}
            <select
              value={adminForm.status}
              onChange={(event) =>
                setAdminForm((current) => ({ ...current, status: event.target.value as AdminUserStatus }))
              }
            >
              <option value="active">{t('active')}</option>
              <option value="disabled">{t('disabled')}</option>
            </select>
          </label>
          <button className="primary" disabled={busy}>
            {adminForm.id ? <Save size={16} /> : <Plus size={16} />}
            {adminForm.id ? t('save') : t('create')}
          </button>
          {adminForm.id ? (
            <button className="ghost" type="button" onClick={onCancel}>
              {t('cancel')}
            </button>
          ) : null}
        </form>
      </section>

      <section className="panel">
        <PanelTitle icon={<ShieldCheck size={18} />} title={t('adminUserList')} />
        <DataTable
          empty={t('noAdminUsers')}
          columns={[t('username'), t('status'), t('lastLogin'), t('updatedAt'), '']}
          rows={adminUsers.map((user) => [
            <strong className={user.status === 'active' ? '' : 'muted'}>{user.username}</strong>,
            <StatusPill label={user.status === 'active' ? t('active') : t('disabled')} tone={user.status === 'active' ? 'good' : 'off'} />,
            user.lastLoginAt ? formatTime(user.lastLoginAt, locale) : <span className="muted">{t('never')}</span>,
            formatTime(user.updatedAt, locale),
            <div className="row-actions">
              <button className="icon" title={t('editAdminUser')} onClick={() => onEdit(user)}>
                <Pencil size={15} />
              </button>
              {user.status === 'active' ? (
                <button className="icon danger" title={t('disableAdminUser')} onClick={() => onDisable(user)}>
                  <Trash2 size={15} />
                </button>
              ) : null}
            </div>
          ])}
        />
      </section>
    </section>
  );
}

function ActivityView({
  filter,
  items,
  locale,
  query,
  setFilter,
  setQuery,
  t
}: {
  filter: ActivityObjectType;
  items: ActivityRecord[];
  locale: Locale;
  query: string;
  setFilter: (filter: ActivityObjectType) => void;
  setQuery: (query: string) => void;
  t: Translator;
}) {
  const filters: ActivityObjectType[] = ['all', 'desktop', 'webapp', 'admin', 'system'];

  return (
    <section className="panel">
      <PanelTitle icon={<Activity size={18} />} title={t('activityLog')} />
      <div className="toolbar">
        <div className="filter-tabs" role="tablist" aria-label={t('activityLog')}>
          {filters.map((item) => (
            <button
              key={item}
              className={filter === item ? 'active' : ''}
              role="tab"
              aria-selected={filter === item}
              onClick={() => setFilter(item)}
            >
              {activityFilterLabel(item, t)}
            </button>
          ))}
        </div>
        <SearchField label={t('searchActivity')} value={query} onChange={setQuery} />
      </div>
      <ActivityList items={items} locale={locale} t={t} />
    </section>
  );
}

function ActivityList({ items, locale, t }: { items: ActivityRecord[]; locale: Locale; t: Translator }) {
  if (items.length === 0) {
    return <div className="empty">{t('noActivity')}</div>;
  }
  return (
    <div className="activity-list">
      {items.map((item) => (
        <div className="activity-row" key={item.id}>
          <span className="activity-category">{activityFilterLabel(item.objectType, t)}</span>
          <div className="activity-main">
            <strong>{item.message}</strong>
            <small>{item.details || item.publicHost || t('details')}</small>
            <small>{activityMeta(item, t)}</small>
          </div>
          <code>{item.type}</code>
          {activityStatus(item, t)}
          <time>{formatTime(item.createdAt, locale)}</time>
        </div>
      ))}
    </div>
  );
}

function WebAppsTable({
  locale,
  readonlyDelete,
  t,
  webapps,
  onDelete,
  onEdit
}: {
  locale: Locale;
  readonlyDelete?: boolean;
  t: Translator;
  webapps: WebAppRecord[];
  onDelete: (route: Route) => void;
  onEdit: (route: Route) => void;
}) {
  return (
    <DataTable
      empty={t('noWebApps')}
      columns={[t('webApp'), t('route'), t('localTarget'), t('status'), t('traffic'), '']}
      rows={webapps.map((webapp) => [
        <div className="table-meta">
          <HostCell host={webapp.publicHost} url={webapp.publicUrl} t={t} />
          <small>{webapp.name || webapp.routeId}</small>
        </div>,
        <code>{shortID(webapp.routeId)}</code>,
        <code>{webapp.targetUrl}</code>,
        webAppStatus(webapp, t),
        <div className="table-meta">
          <TrafficMeta stats={webapp.traffic} t={t} />
          <small>
            {t('lastAccess')}: {webapp.lastAccessAt ? formatTime(webapp.lastAccessAt, locale) : t('never')}
          </small>
        </div>,
        <div className="row-actions">
          <button className="icon" title={t('editWebApp')} onClick={() => onEdit(webapp.route)}>
            <Pencil size={15} />
          </button>
          {readonlyDelete ? null : (
            <button className="icon danger" title={t('webAppDeleted')} onClick={() => onDelete(webapp.route)}>
              <Trash2 size={15} />
            </button>
          )}
        </div>
      ])}
    />
  );
}

function HostCell({ host, url, t }: { host: string; url: string; t: Translator }) {
  return (
    <div className="host-cell">
      <strong>{host}</strong>
      <button className="inline-icon" title={t('copyPublicUrl')} onClick={() => copyText(url || publicURL(host))}>
        <Link2 size={14} />
      </button>
    </div>
  );
}

function TrafficMeta({ stats, t }: { stats: { requestCount: number; bytesIn: number; bytesOut: number }; t: Translator }) {
  return (
    <div className="traffic-meta">
      <strong>{formatBytes(stats.bytesIn + stats.bytesOut)}</strong>
      <small>{formatTemplate(t('trafficInOut'), { in: formatBytes(stats.bytesIn), out: formatBytes(stats.bytesOut) })}</small>
      <small>{formatTemplate(t('requestCount'), { count: stats.requestCount })}</small>
    </div>
  );
}

function SearchField({
  label,
  value,
  onChange
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="search-field">
      <Search size={15} />
      <input value={value} onChange={(event) => onChange(event.target.value)} placeholder={label} aria-label={label} />
    </label>
  );
}

function SegmentedRange({ value, onChange, t }: { value: TrafficRange; onChange: (range: TrafficRange) => void; t: Translator }) {
  const ranges: TrafficRange[] = ['hour', 'day', 'month'];
  return (
    <div className="segmented range-segmented" role="group" aria-label={t('trafficRange')}>
      {ranges.map((range) => (
        <button key={range} className={value === range ? 'active' : ''} onClick={() => onChange(range)}>
          {t(range)}
        </button>
      ))}
    </div>
  );
}

function TrafficChart({ points, t }: { points: OverviewResponse['traffic']; t: Translator }) {
  if (points.length === 0 || points.every((point) => point.totalBytes === 0)) {
    return <div className="empty">{t('noTraffic')}</div>;
  }
  const max = Math.max(...points.map((point) => point.totalBytes), 1);
  return (
    <div className="traffic-chart" aria-label={t('traffic')}>
      {points.map((point, index) => (
        <div className="traffic-bar" key={point.bucket} tabIndex={0}
          aria-label={`${point.label}, ${t('inbound')} ${formatBytes(point.bytesIn)}, ${t('outbound')} ${formatBytes(point.bytesOut)}`}>
          <div className="traffic-tooltip" aria-hidden="true"><strong>{point.label} UTC</strong><span>{t('inbound')} · {formatBytes(point.bytesIn)}</span><span>{t('outbound')} · {formatBytes(point.bytesOut)}</span></div>
          <div className="traffic-track">
            <span
              className="traffic-fill in"
              style={{ height: `${(point.bytesIn / max) * 100}%` }}
              title={formatTemplate(t('bytesInValue'), { value: formatBytes(point.bytesIn) })}
            />
            <span
              className="traffic-fill out"
              style={{ height: `${(point.bytesOut / max) * 100}%` }}
              title={formatTemplate(t('bytesOutValue'), { value: formatBytes(point.bytesOut) })}
            />
          </div>
          <small className={index % Math.ceil(points.length / 6) === 0 ? 'chart-tick' : 'chart-tick hidden-tick'}>{point.label}</small>
        </div>
      ))}
    </div>
  );
}

function NavButton({
  active,
  icon,
  children,
  onClick
}: {
  active: boolean;
  icon: ReactNode;
  children: ReactNode;
  onClick: () => void;
}) {
  return (
    <button className={`nav-item ${active ? 'active' : ''}`} onClick={onClick}>
      {icon}
      {children}
    </button>
  );
}

function MetricTile({
  icon,
  label,
  value,
  tone,
  detail
}: {
  icon: ReactNode;
  label: string;
  value: string | number;
  tone?: 'good' | 'warn';
  detail?: string;
}) {
  const textValue = String(value);
  const textClass = textValue.length > 12 ? ' text' : '';
  return (
    <div className={`metric ${tone ?? ''}${textClass}`}>
      <div>{icon}</div>
      <span>{label}</span>
      <strong>{value}</strong>
      {detail ? <small className="metric-detail">{detail}</small> : null}
    </div>
  );
}

function PanelTitle({ icon, title }: { icon: ReactNode; title: string }) {
  return (
    <div className="panel-title">
      {icon}
      <h2>{title}</h2>
    </div>
  );
}

function DataTable({
  columns,
  rows,
  empty
}: {
  columns: string[];
  rows: ReactNode[][];
  empty: string;
}) {
  if (rows.length === 0) {
    return <div className="empty">{empty}</div>;
  }
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {columns.map((column) => (
              <th key={column}>{column}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={index}>
              {row.map((cell, cellIndex) => (
                <td key={cellIndex}>{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function StatusPill({ label, tone }: { label: string; tone: 'good' | 'warn' | 'off' }) {
  return <span className={`pill ${tone}`}>{label}</span>;
}


function webAppStatus(webapp: WebAppRecord, t: Translator) {
  if (!webapp.tokenId) {
    return <StatusPill label={t('routeNeedsAgent')} tone="warn" />;
  }
  if (!webapp.active) {
    return <StatusPill label={t('disabled')} tone="off" />;
  }
  if (!webapp.online) {
    return <StatusPill label={t('webAppOffline')} tone="warn" />;
  }
  return <StatusPill label={t('running')} tone="good" />;
}

function activityStatus(item: ActivityRecord, t: Translator) {
  if (item.error) {
    return <StatusPill label={t('error')} tone="warn" />;
  }
  if (item.statusCode) {
    const tone = item.statusCode >= 500 ? 'warn' : item.statusCode >= 400 ? 'off' : 'good';
    return <StatusPill label={String(item.statusCode)} tone={tone} />;
  }
  return <span />;
}

function activityMeta(item: ActivityRecord, t: Translator) {
  const parts = [
    item.publicHost,
    item.routeId ? `${t('route')}: ${shortID(item.routeId)}` : '',
    item.sessionId ? `${t('session')}: ${shortID(item.sessionId)}` : '',
    item.bytesIn || item.bytesOut
      ? formatTemplate(t('trafficInOut'), { in: formatBytes(item.bytesIn ?? 0), out: formatBytes(item.bytesOut ?? 0) })
      : '',
    item.error ? `${t('error')}: ${item.error}` : ''
  ].filter(Boolean);
  return parts.length > 0 ? parts.join(' / ') : t('event');
}

function activityFilterLabel(filter: ActivityObjectType, t: Translator) {
  const labels: Record<ActivityObjectType, TranslationKey> = {
    all: 'all',
    desktop: 'activityDesktop',
    webapp: 'activityWebApps',
    admin: 'activityAdmins',
    system: 'activitySystem'
  };
  return t(labels[filter]);
}

function desktopDisplayName(desktop: DesktopRecord) {
  return desktop.deviceName || desktop.tokenName || desktop.ownerName || desktop.ownerEmail || desktop.deviceId;
}

function desktopUsername(desktop: DesktopRecord) {
  return desktop.ownerName || desktop.ownerEmail || desktop.ownerUserId || desktop.deviceName || desktop.deviceId;
}

function desktopConnectionIdentity(desktop: DesktopRecord) {
  return desktop.deviceName || desktop.tokenName || desktop.deviceId;
}

function desktopSearchText(desktop: DesktopRecord) {
  return [
    desktop.deviceName,
    desktop.deviceId,
    desktop.ownerName,
    desktop.ownerEmail,
    desktop.ownerUserId,
    desktop.publicHost,
    desktop.remoteAddr,
    desktop.tokenName,
    desktop.sessionId
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function webappSearchText(webapp: WebAppRecord) {
  return [
    webapp.name,
    webapp.publicHost,
    webapp.targetUrl,
    webapp.routeId,
    webapp.deviceName,
    webapp.deviceId,
    webapp.tokenId
  ]
    .filter(Boolean)
    .join(' ')
    .toLowerCase();
}

function viewTitle(view: View, t: Translator) {
  const titles: Record<View, TranslationKey> = {
    analytics: 'navAnalytics',
    overview: 'navOverview',
    desktops: 'navDesktops',
    webapps: 'navWebApps',
    admins: 'adminUsers',
    activity: 'navActivity'
  };
  return t(titles[view]);
}

function viewFromPath(path: string): View {
  switch (path) {
    case '/analytics':
      return 'analytics';
    case '/desktops':
      return 'desktops';
    case '/webapps':
      return 'webapps';
    case '/activity':
      return 'activity';
    case '/admins':
      return 'admins';
    case '/overview':
    default:
      return 'overview';
  }
}

function viewPath(view: View) {
  const paths: Record<View, string> = {
    analytics: '/analytics',
    overview: '/overview',
    desktops: '/desktops',
    webapps: '/webapps',
    activity: '/activity',
    admins: '/admins'
  };
  return paths[view];
}

function currentPath() {
  return typeof window === 'undefined' ? '/overview' : window.location.pathname || '/';
}

function formatTime(value: string, locale: Locale) {
  return new Intl.DateTimeFormat(locale, {
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(value));
}

function shortID(value: string) {
  return value.length > 14 ? `${value.slice(0, 14)}...` : value;
}

function publicURL(host: string) {
  return `https://${host}`;
}

function copyText(value: string) {
  void navigator.clipboard?.writeText(value);
}

function errorMessage(err: unknown, t: Translator) {
  if (err instanceof ApiError || err instanceof Error) {
    return err.message;
  }
  return t('requestFailed');
}

function formatBytes(value: number) {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let next = Math.max(0, value);
  let unit = 0;
  while (next >= 1024 && unit < units.length - 1) {
    next /= 1024;
    unit += 1;
  }
  if (unit === 0) {
    return `${Math.round(next)} ${units[unit]}`;
  }
  return `${next >= 10 ? next.toFixed(0) : next.toFixed(1)} ${units[unit]}`;
}

function formatTemplate(template: string, values: Record<string, string | number>) {
  return Object.entries(values).reduce((next, [key, value]) => next.replace(`{${key}}`, String(value)), template);
}

function initialLocale(): Locale {
  const stored = readStorage(localeStorageKey);
  if (isLocale(stored)) {
    return stored;
  }
  const language = typeof navigator === 'undefined' ? '' : navigator.language.toLowerCase();
  return language.startsWith('zh') ? 'zh-CN' : 'en-US';
}

function initialThemeMode(): ThemeMode {
  const stored = readStorage(themeStorageKey);
  return isThemeMode(stored) ? stored : 'system';
}

function resolveTheme(mode: ThemeMode): EffectiveTheme {
  if (mode === 'light' || mode === 'dark') {
    return mode;
  }
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'light';
}

function readStorage(key: string) {
  try {
    return window.localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStorage(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value);
  } catch {
    // Ignore unavailable storage, such as hardened privacy contexts.
  }
}
