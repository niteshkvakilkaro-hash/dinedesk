import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useLocation } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Bot, Check, Loader2, MessageCircle, Phone, Send, ShoppingBag, X } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { cleanPhoneInput, formatTime } from '@/lib/format';
import { cartCount, useCart } from '../cart';
import { telHref, useLocalized, useOpenStatus, useSiteMenu, whatsappHref } from '../data';
import { useActiveRoom } from '../hotel';
import { recentOrders, useMoney } from '../ordering';
import { siteHost } from '@/lib/host';
import type { DayAvailability } from '../reservations';
import type { CustomerOrder } from '../types';
import { PREVIEW } from '../preview';
import { useActiveTable } from '../table';
import type { MenuItem, SiteData } from '../types';
import { useOpenLabel } from '../components/bits';
import { FoodTypeMark } from '../components/bits';
import { AddButton } from '../order/AddToCart';
import { orderMode } from '../order/mode';
import { findDishes, recommend, topicOf, type BotTopic } from './bot';

/** Pages where nothing floats over the content (paying, tracking, the style guide). */
function useQuietPage(site: SiteData) {
  const { pathname } = useLocation();
  const table = useActiveTable(site);
  const room = useActiveRoom(site);
  return PREVIEW || !!table || !!room || pathname.startsWith('/checkout') || pathname.startsWith('/order/') || pathname.startsWith('/style-guide') || pathname.startsWith('/t/');
}

/** Floating help on every page: the assistant, WhatsApp and a call button (only what the business has). */
export function Engage({ site }: { site: SiteData }) {
  const { t } = useTranslation();
  const quiet = useQuietPage(site);
  const [chat, setChat] = useState(false);
  const phone = site.content.contact.phone;
  const whatsapp = site.content.contact.whatsapp; // only sent once the owner confirmed it is on WhatsApp
  if (quiet) return null;
  return (
    <>
      <div className="s-fab-stack" data-open={chat || undefined}>
        {phone && (
          <a href={telHref(phone)} className="s-fab s-fab-call" aria-label={t('site.engage.call', { name: site.name })} title={t('site.engage.callShort')}>
            <Phone className="h-5 w-5" aria-hidden="true" />
          </a>
        )}
        {whatsapp && (
          <a href={whatsappHref(whatsapp, t('site.whatsappHello', { name: site.name }))} target="_blank" rel="noopener noreferrer" className="s-fab s-fab-wa" aria-label={t('order.whatsapp', { name: site.name })} title="WhatsApp">
            <MessageCircle className="h-5 w-5" aria-hidden="true" />
          </a>
        )}
        <button type="button" className="s-fab s-fab-bot" onClick={() => setChat((v) => !v)} aria-expanded={chat} aria-controls="site-chat" aria-label={chat ? t('site.engage.closeChat') : t('site.engage.openChat')}>
          {chat ? <X className="h-6 w-6" aria-hidden="true" /> : <Bot className="h-6 w-6" aria-hidden="true" />}
          {!chat && <span className="s-fab-ping" aria-hidden="true" />}
        </button>
      </div>
      {chat && <SiteChat site={site} onClose={() => setChat(false)} />}
      <ExitIntent site={site} />
    </>
  );
}

const localIsoDate = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

interface Msg {
  from: 'bot' | 'me';
  text?: string;
  dishes?: MenuItem[];
  links?: { label: string; to?: string; href?: string }[];
}

/** The website assistant: quick answers from the business's own details and menu (no AI, nothing sent anywhere). */
function SiteChat({ site, onClose }: { site: SiteData; onClose: () => void }) {
  const { t } = useTranslation();
  const l = useLocalized();
  const { data: menu } = useSiteMenu();
  const status = useOpenStatus(site);
  const openLabel = useOpenLabel(status);
  const [msgs, setMsgs] = useState<Msg[]>(() => [{ from: 'bot', text: t('site.bot.hello', { name: site.name }) }]);
  const [text, setText] = useState('');
  const list = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const c = site.content.contact;
  const canOrder = !!orderMode(site);

  useEffect(() => {
    input.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  useEffect(() => {
    list.current?.scrollTo({ top: list.current.scrollHeight, behavior: 'smooth' });
  }, [msgs]);

  const talk: Msg['links'] = [
    ...(c.whatsapp ? [{ label: t('site.bot.whatsapp'), href: whatsappHref(c.whatsapp, t('site.whatsappHello', { name: site.name })) }] : []),
    ...(c.phone ? [{ label: t('site.bot.call'), href: telHref(c.phone) }] : []),
  ];

  const reply = (topic: BotTopic | null, raw: string): Msg => {
    switch (topic) {
      case 'hello':
        return { from: 'bot', text: t('site.bot.hi') };
      case 'thanks':
        return { from: 'bot', text: t('site.bot.welcome') };
      case 'hours': {
        if (!status || !site.opening_hours) return { from: 'bot', text: t('site.bot.noHours'), links: talk };
        const today = site.opening_hours[status.today];
        const todayText = today && !today.closed ? t('site.bot.todayHours', { from: formatTime(today.open), to: formatTime(today.close) }) : t('site.bot.closedToday');
        return { from: 'bot', text: [openLabel ? `${openLabel.label}${openLabel.detail ? ` · ${openLabel.detail}` : ''}.` : null, todayText].filter(Boolean).join(' '), links: [{ label: t('site.bot.allHours'), to: '/contact' }] };
      }
      case 'location':
      case 'parking':
        if (!c.address) return { from: 'bot', text: t('site.bot.noAddress'), links: talk };
        return {
          from: 'bot',
          text: topic === 'parking' && c.parking ? `${c.parking}` : t('site.bot.address', { address: c.address }),
          links: [...(c.map_url || site.content.socials.google_maps ? [{ label: t('site.bot.directions'), href: (c.map_url || site.content.socials.google_maps)! }] : []), { label: t('site.bot.contactPage'), to: '/contact' }],
        };
      case 'veg': {
        const dishes = recommend(menu, true);
        return dishes.length ? { from: 'bot', text: t('site.bot.vegHere'), dishes, links: [{ label: t('site.bot.fullMenu'), to: '/menu' }] } : { from: 'bot', text: t('site.bot.noVeg'), links: talk };
      }
      case 'book':
        if (site.reservations?.enabled) return { from: 'bot', text: t('site.bot.bookYes'), links: [{ label: t('site.bot.bookNow'), to: '/reserve' }] };
        return { from: 'bot', text: t('site.bot.bookCall'), links: talk };
      case 'rooms':
        if (site.hotel?.has_rooms) return { from: 'bot', text: t('site.bot.rooms'), links: [{ label: t('site.bot.seeRooms'), to: '/rooms' }] };
        return { from: 'bot', text: t('site.bot.noRooms'), links: talk };
      case 'offers': {
        const code = site.growth?.banners.find((b) => b.coupon_code)?.coupon_code;
        if (code) return { from: 'bot', text: t('site.bot.offerCode', { code }), links: site.growth?.has_offers ? [{ label: t('site.bot.allOffers'), to: '/offers' }] : undefined };
        if (site.growth?.has_offers) return { from: 'bot', text: t('site.bot.offers'), links: [{ label: t('site.bot.allOffers'), to: '/offers' }] };
        return { from: 'bot', text: t('site.bot.noOffers') };
      }
      case 'delivery': {
        const types = site.ordering.types.filter((x) => x !== 'room_service');
        if (!canOrder || !types.length) return { from: 'bot', text: t('site.bot.noOrdering'), links: talk };
        return { from: 'bot', text: t('site.bot.ordering', { types: types.map((x) => t(`order.type.${x}`)).join(', ') }), links: [{ label: t('site.bot.orderNow'), to: '/menu' }] };
      }
      case 'contact':
        return talk.length ? { from: 'bot', text: t('site.bot.talk'), links: talk } : { from: 'bot', text: t('site.bot.contactPageText'), links: [{ label: t('site.bot.contactPage'), to: '/contact' }] };
      default: {
        const found = findDishes(menu, raw, (i) => [i.name, l(i, 'name') ?? ''], 4);
        if (found.length) return { from: 'bot', text: t('site.bot.found'), dishes: found };
        if (topic === 'menu') {
          const dishes = recommend(menu);
          return { from: 'bot', text: t('site.bot.popular'), dishes, links: [{ label: t('site.bot.fullMenu'), to: '/menu' }] };
        }
        return { from: 'bot', text: t('site.bot.dontKnow'), links: [...talk, { label: t('site.bot.fullMenu'), to: '/menu' }] };
      }
    }
  };

  /** Answers that need live data: the latest order's status, today's free booking times. */
  const live = async (topic: BotTopic | null): Promise<Msg | null> => {
    if (topic === 'track') {
      const last = recentOrders(siteHost())[0];
      if (!last) return { from: 'bot', text: t('site.bot.noOrder'), links: [{ label: t('site.bot.myOrders'), to: '/orders' }, ...talk] };
      const link = { label: t('site.bot.trackIt'), to: `/order/${last.id}?t=${encodeURIComponent(last.token)}` };
      try {
        const o = (await api.get<CustomerOrder>(`/site/orders/${last.id}`, { t: last.token })).data;
        return { from: 'bot', text: t('site.bot.orderStatus', { number: o.number, status: t(`order.status.${o.status}`) }), links: [link] };
      } catch {
        return { from: 'bot', text: t('site.bot.orderLink', { number: last.number }), links: [link] };
      }
    }
    if (topic === 'book' && site.reservations?.enabled) {
      try {
        const day = (await api.get<DayAvailability>('/site/reservations/availability', { date: localIsoDate(), party_size: 2 })).data;
        const free = day.slots.filter((s) => s.available).slice(0, 4).map((s) => formatTime(s.time));
        if (free.length) return { from: 'bot', text: t('site.bot.freeToday', { times: free.join(', ') }), links: [{ label: t('site.bot.bookNow'), to: '/reserve' }] };
      } catch {
        /* fall back to the plain answer */
      }
    }
    return null;
  };

  const ask = async (q: string, topic?: BotTopic) => {
    const clean = q.trim();
    if (!clean) return;
    const found = topic ? null : findDishes(menu, clean, (i) => [i.name, l(i, 'name') ?? ''], 4);
    const guessed = topic ?? topicOf(clean);
    setMsgs((m) => [...m, { from: 'me', text: clean }]);
    setText('');
    // A dish name wins over a vague topic ("paneer price" is about paneer).
    const answer = found?.length && (!guessed || guessed === 'menu') ? { from: 'bot' as const, text: t('site.bot.found'), dishes: found } : ((await live(guessed)) ?? reply(guessed, clean));
    setMsgs((m) => [...m, answer]);
  };

  const chips: [BotTopic, string][] = [
    ['menu', t('site.bot.chip.popular')],
    ['hours', t('site.bot.chip.hours')],
    ['location', t('site.bot.chip.location')],
    ...(menu?.some((cat) => cat.items.some((i) => i.food_type === 'veg')) ? [['veg', t('site.bot.chip.veg')] as [BotTopic, string]] : []),
    ...(site.reservations?.enabled ? [['book', t('site.bot.chip.book')] as [BotTopic, string]] : []),
    ...(site.hotel?.has_rooms ? [['rooms', t('site.bot.chip.rooms')] as [BotTopic, string]] : []),
    ...(site.growth?.has_offers || site.growth?.banners.some((b) => b.coupon_code) ? [['offers', t('site.bot.chip.offers')] as [BotTopic, string]] : []),
    ...(canOrder ? [['delivery', t('site.bot.chip.order')] as [BotTopic, string]] : []),
    ...(recentOrders(siteHost()).length ? [['track', t('site.bot.chip.track')] as [BotTopic, string]] : []),
    ['contact', t('site.bot.chip.talk')],
  ];

  return (
    <section id="site-chat" className="s-chat s-card" role="dialog" aria-labelledby="site-chat-title">
      <header className="s-chat-head">
        <span className="s-chat-avatar" aria-hidden="true">
          <Bot className="h-5 w-5" />
        </span>
        <div className="min-w-0 flex-1">
          <h2 id="site-chat-title" className="truncate font-bold">{t('site.bot.title', { name: site.name })}</h2>
          <p className="text-xs opacity-80">{t('site.bot.subtitle')}</p>
        </div>
        <button type="button" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full" aria-label={t('common.close')}>
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
      </header>
      <div ref={list} className="s-chat-list" aria-live="polite">
        {msgs.map((m, i) => (
          <ChatBubble key={i} msg={m} />
        ))}
      </div>
      <div className="s-chat-chips" role="group" aria-label={t('site.bot.suggestions')}>
        {chips.map(([topic, label]) => (
          <button key={topic} type="button" className="s-chip shrink-0 px-3 py-1.5 text-sm" onClick={() => void ask(label, topic)}>
            {label}
          </button>
        ))}
      </div>
      <form className="s-chat-form" onSubmit={(e) => { e.preventDefault(); void ask(text); }}>
        <input ref={input} value={text} onChange={(e) => setText(e.target.value)} maxLength={200} className="s-input min-w-0 flex-1" placeholder={t('site.bot.placeholder')} aria-label={t('site.bot.placeholder')} enterKeyHint="send" />
        <button type="submit" className="s-btn s-btn-primary !min-h-11 !px-3" aria-label={t('site.bot.send')} disabled={!text.trim()}>
          <Send className="h-4 w-4" aria-hidden="true" />
        </button>
      </form>
    </section>
  );
}

function ChatBubble({ msg }: { msg: Msg }) {
  const l = useLocalized();
  const money = useMoney();
  const linkClass = 's-chip inline-flex min-h-9 items-center px-3 text-sm font-semibold';
  return (
    <div className={`s-chat-msg ${msg.from === 'me' ? 'is-me' : ''}`}>
      {msg.text && <p className="s-chat-bubble">{msg.text}</p>}
      {msg.dishes && msg.dishes.length > 0 && (
        <ul className="mt-2 grid gap-2">
          {msg.dishes.map((d) => (
            <li key={d.id} className="s-chat-dish">
              {d.image && <img src={d.image.src} alt="" loading="lazy" className="h-12 w-12 shrink-0 rounded-lg object-cover" />}
              <div className="min-w-0 flex-1">
                <p className="flex items-center gap-1.5 text-sm font-semibold">
                  <FoodTypeMark type={d.food_type} />
                  <span className="truncate">{l(d, 'name')}</span>
                </p>
                <p className="text-xs tabular-nums opacity-75">{money(d.variants.find((v) => v.is_default)?.price ?? d.price)}</p>
              </div>
              <AddButton item={d} className="!min-h-9 !px-3" />
            </li>
          ))}
        </ul>
      )}
      {msg.links && msg.links.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {msg.links.map((k) =>
            k.to ? (
              <Link key={k.label} to={k.to} className={linkClass}>
                {k.label}
              </Link>
            ) : (
              <a key={k.label} href={k.href} target={k.href?.startsWith('http') ? '_blank' : undefined} rel="noopener noreferrer" className={linkClass}>
                {k.label}
              </a>
            ),
          )}
        </div>
      )}
    </div>
  );
}

const EXIT_KEY = 'dd_exit_seen';
const EXIT_DAYS = 7;

function exitSeenRecently(): boolean {
  try {
    const at = Number(localStorage.getItem(EXIT_KEY) ?? 0);
    return Date.now() - at < EXIT_DAYS * 86_400_000;
  } catch {
    return true; // no storage: don't risk showing it on every visit
  }
}
function markExitSeen() {
  try {
    localStorage.setItem(EXIT_KEY, String(Date.now()));
  } catch {
    /* ignore */
  }
}
/** True when the festive offer popup already opened in this visit (one popup per visit is plenty). */
function popupShownThisVisit(): boolean {
  try {
    return sessionStorage.getItem('dd_popup_shown') === '1';
  } catch {
    return false;
  }
}

/**
 * Exit intent: when a guest is about to leave (pointer heads for the tab bar on a computer; a
 * quick scroll back up on a phone), once a week at most. With dishes in the cart it reminds them
 * of the order; otherwise it offers "get offers on WhatsApp".
 */
function ExitIntent({ site }: { site: SiteData }) {
  const quiet = useQuietPage(site);
  const [open, setOpen] = useState(false);
  const lines = useCart((s) => s.lines);
  useEffect(() => {
    if (quiet || exitSeenRecently()) return undefined;
    const started = Date.now();
    const ready = () => Date.now() - started > 8000 && !popupShownThisVisit() && !document.querySelector('[role="dialog"][aria-modal="true"]');
    const show = () => {
      if (!ready()) return;
      markExitSeen();
      setOpen(true);
      cleanup();
    };
    const onOut = (e: MouseEvent) => {
      if (!e.relatedTarget && e.clientY <= 4) show();
    };
    let lastY = window.scrollY;
    let lastT = performance.now();
    const onScroll = () => {
      const y = window.scrollY;
      const now = performance.now();
      // A fast flick back up after reading a good way down the page.
      if (lastY > 900 && lastY - y > 140 && now - lastT < 180 && Date.now() - started > 20000) show();
      lastY = y;
      lastT = now;
    };
    const cleanup = () => {
      document.removeEventListener('mouseout', onOut);
      window.removeEventListener('scroll', onScroll);
    };
    document.addEventListener('mouseout', onOut);
    window.addEventListener('scroll', onScroll, { passive: true });
    return cleanup;
  }, [quiet]);
  if (!open) return null;
  return <ExitDialog site={site} cart={cartCount(lines) > 0 && !!orderMode(site)} onClose={() => setOpen(false)} />;
}

function ExitDialog({ site, cart, onClose }: { site: SiteData; cart: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const setCartOpen = useCart((s) => s.setOpen);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const code = site.growth?.banners.find((b) => b.coupon_code)?.coupon_code ?? null;
  const join = useMutation<unknown, ApiError>({ mutationFn: () => api.post('/site/subscribe', { name: name.trim(), phone }) });
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);
  const submit = (e: FormEvent) => {
    e.preventDefault();
    join.mutate();
  };
  const fieldError = (f: string) => join.error?.errors?.[f]?.[0];

  let body: ReactNode;
  if (cart) {
    body = (
      <>
        <span className="s-exit-icon" aria-hidden="true"><ShoppingBag className="h-7 w-7" /></span>
        <h2 id="exit-title" className="s-h2 mt-4">{t('site.exit.cartTitle')}</h2>
        <p className="s-muted mt-2">{t('site.exit.cartText')}</p>
        <button type="button" className="s-btn s-btn-primary mt-6 w-full" autoFocus onClick={() => { onClose(); setCartOpen(true); }}>
          {t('site.exit.cartCta')}
        </button>
      </>
    );
  } else if (join.isSuccess) {
    body = (
      <>
        <span className="s-exit-icon is-ok" aria-hidden="true"><Check className="h-7 w-7" /></span>
        <h2 id="exit-title" className="s-h2 mt-4">{t('site.exit.thanksTitle')}</h2>
        <p className="s-muted mt-2">{code ? t('site.exit.thanksCode') : t('site.exit.thanksText')}</p>
        {code && <p className="s-offer-code mt-4 inline-block text-lg">{code}</p>}
        <button type="button" className="s-btn s-btn-primary mt-6 w-full" autoFocus onClick={onClose}>{t('site.exit.done')}</button>
      </>
    );
  } else {
    body = (
      <>
        <span className="s-exit-icon" aria-hidden="true"><MessageCircle className="h-7 w-7" /></span>
        <h2 id="exit-title" className="s-h2 mt-4">{t('site.exit.title')}</h2>
        <p className="s-muted mt-2">{code ? t('site.exit.textCode') : t('site.exit.text', { name: site.name })}</p>
        <form className="mt-5 space-y-3 text-start" onSubmit={submit} noValidate>
          <div>
            <label htmlFor="exit-name" className="text-sm font-semibold">{t('site.exit.name')}</label>
            <input id="exit-name" value={name} onChange={(e) => setName(e.target.value)} className="s-input mt-1 w-full" autoComplete="given-name" maxLength={80} required autoFocus />
            {fieldError('name') && <p className="mt-1 text-sm font-semibold text-[#b91c1c]">{fieldError('name')}</p>}
          </div>
          <div>
            <label htmlFor="exit-phone" className="text-sm font-semibold">{t('site.exit.phone')}</label>
            <input id="exit-phone" type="tel" inputMode="tel" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(cleanPhoneInput(e.target.value))} className="s-input mt-1 w-full" placeholder="98765 43210" required />
            {fieldError('phone') && <p className="mt-1 text-sm font-semibold text-[#b91c1c]">{fieldError('phone')}</p>}
          </div>
          {join.isError && !join.error.errors && <p role="alert" className="text-sm font-semibold text-[#b91c1c]">{join.error.message}</p>}
          <button type="submit" className="s-btn s-btn-primary w-full" disabled={join.isPending || name.trim().length < 2 || phone.replace(/\D/g, '').length < 10}>
            {join.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {t('site.exit.join')}
          </button>
          <p className="s-small s-muted text-center">{t('site.exit.consent')}</p>
        </form>
      </>
    );
  }

  return (
    <div className="fixed inset-0 z-[85] flex items-end justify-center bg-black/55 p-4 backdrop-blur-[2px] sm:items-center" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-labelledby="exit-title" className="s-card s-exit relative w-full max-w-md p-6 text-center sm:p-8" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} className="absolute end-2 top-2 flex h-11 w-11 items-center justify-center" aria-label={t('common.close')}>
          <X className="h-5 w-5" aria-hidden="true" />
        </button>
        {body}
      </div>
    </div>
  );
}
