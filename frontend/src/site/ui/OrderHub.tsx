import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router';
import { useTranslation } from 'react-i18next';
import { ArrowRight, Search } from 'lucide-react';
import { featuredItems, useLocalized, useSiteMenu } from '../data';
import { useReduceMotion } from '@/stores/motion';
import type { MenuItem, SiteData } from '../types';
import { DishImage } from './primitives';
import { orderMode } from '../order/mode';

interface Slide {
  key: string;
  eyebrow: string;
  title: string;
  text: string | null;
  code: string | null;
  cta: string;
  to: string;
  dish: MenuItem | null;
}

/**
 * Food-app strip under the home hero: a search bar, a swipeable offer card and the menu's
 * categories with a photo each. Built only from the business's real offers and dishes.
 */
export function OrderHub({ site }: { site: SiteData }) {
  const { t } = useTranslation();
  const l = useLocalized();
  const navigate = useNavigate();
  const { data: menu } = useSiteMenu();
  const [q, setQ] = useState('');
  if (!site.has_menu || !menu?.length) return null;

  const dishes = menu.flatMap((c) => c.items).filter((i) => i.is_available);
  const withPhoto = dishes.filter((i) => i.image);
  const picks = featuredItems(menu, 6, 1).filter((i) => i.image);
  const canOrder = !!orderMode(site);

  // Offers the owner runs (with a coupon code where there is one), then a dish of the day.
  const slides: Slide[] = [];
  for (const [n, b] of (site.growth?.banners ?? []).filter((x) => x.placement !== 'bar' || x.coupon_code).slice(0, 3).entries()) {
    slides.push({
      key: `b${b.id}`,
      eyebrow: t('site.hub.offer'),
      title: l(b, 'title') ?? b.title,
      text: l(b, 'text'),
      code: b.coupon_code,
      cta: b.cta_label || (canOrder ? t('site.hub.orderNow') : t('site.hub.seeMenu')),
      to: b.cta_link || '/menu',
      dish: picks[n % Math.max(picks.length, 1)] ?? withPhoto[n] ?? null,
    });
  }
  const special = picks[slides.length % Math.max(picks.length, 1)] ?? withPhoto[0];
  if (special) {
    slides.push({
      key: 'special',
      eyebrow: special.is_chefs_special ? t('site.chefsSpecial') : t('site.hub.special'),
      title: l(special, 'name') ?? special.name,
      text: l(special, 'description'),
      code: null,
      cta: canOrder ? t('site.hub.orderNow') : t('site.hub.seeMenu'),
      to: '/menu',
      dish: special,
    });
  }

  const cats = menu
    .map((c) => ({ c, photo: c.items.find((i) => i.image && i.is_available) ?? c.items.find((i) => i.image) ?? null }))
    .filter(({ c }) => c.items.some((i) => i.is_available));

  const submit = (e: FormEvent) => {
    e.preventDefault();
    navigate(q.trim() ? `/menu?q=${encodeURIComponent(q.trim())}` : '/menu');
  };

  return (
    <section className="s-hub s-wrap" aria-label={t('site.hub.label')}>
      <form role="search" onSubmit={submit} className="s-hub-search s-reveal">
        <Search className="s-hub-search-icon h-5 w-5" aria-hidden="true" />
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('site.hub.search', { count: dishes.length })} aria-label={t('site.hub.searchLabel')} enterKeyHint="search" />
        <button type="submit" className="s-hub-search-go" aria-label={t('site.hub.searchLabel')}>
          <ArrowRight className="h-5 w-5" aria-hidden="true" />
        </button>
      </form>

      {slides.length > 0 && <OfferCarousel slides={slides} />}

      {cats.length > 1 && (
        <div className="s-reveal">
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="s-hub-title">{t('site.hub.categories')}</h2>
            <Link to="/menu" className="s-link text-sm font-semibold">{t('site.hub.seeAll')}</Link>
          </div>
          <ul className="s-hub-cats">
            {cats.map(({ c, photo }) => (
              <li key={c.id}>
                <Link to={`/menu#cat-${c.slug}`} className="s-hub-cat">
                  <span className="s-hub-cat-img">{photo ? <DishImage item={photo} sizes="64px" className="h-full w-full" /> : <span aria-hidden="true">{(l(c, 'name') ?? c.name).slice(0, 1)}</span>}</span>
                  <span className="s-hub-cat-name">{l(c, 'name')}</span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

/** Offer cards that swipe sideways (scroll-snap), with dots, and move on by themselves every few seconds. */
function OfferCarousel({ slides }: { slides: Slide[] }) {
  const { t } = useTranslation();
  const row = useRef<HTMLUListElement>(null);
  const [at, setAt] = useState(0);
  const [paused, setPaused] = useState(false);
  const reduce = useReduceMotion();

  useEffect(() => {
    const el = row.current;
    if (!el) return undefined;
    const onScroll = () => setAt(Math.round(el.scrollLeft / Math.max(el.clientWidth, 1)) * (document.dir === 'rtl' ? -1 : 1));
    el.addEventListener('scroll', onScroll, { passive: true });
    return () => el.removeEventListener('scroll', onScroll);
  }, []);
  const go = (i: number) => {
    const el = row.current;
    if (!el) return;
    el.scrollTo({ left: i * el.clientWidth * (document.dir === 'rtl' ? -1 : 1), behavior: reduce ? 'auto' : 'smooth' });
  };
  useEffect(() => {
    if (slides.length < 2 || paused || reduce) return undefined;
    const id = setInterval(() => go((at + 1) % slides.length), 5000);
    return () => clearInterval(id);
  }); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="s-reveal" onPointerEnter={() => setPaused(true)} onPointerLeave={() => setPaused(false)} onFocus={() => setPaused(true)} onBlur={() => setPaused(false)}>
      <ul ref={row} className="s-offers" aria-roledescription="carousel" aria-label={t('site.hub.offers')}>
        {slides.map((s, i) => (
          <li key={s.key} className="s-offer" aria-roledescription="slide" aria-label={t('site.hub.slide', { n: i + 1, count: slides.length })}>
            <div className="s-offer-text">
              <p className="s-offer-eyebrow">{s.eyebrow}</p>
              <p className="s-offer-title">{s.title}</p>
              {s.code ? (
                <p className="s-offer-sub">
                  {t('site.offers.useCode')} <strong className="s-offer-code">{s.code}</strong>
                </p>
              ) : (
                s.text && <p className="s-offer-sub line-clamp-2">{s.text}</p>
              )}
              <Link to={s.to} className="s-offer-cta" tabIndex={i === at ? 0 : -1}>
                {s.cta}
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </Link>
            </div>
            {s.dish && (
              <span className="s-offer-dish" aria-hidden="true">
                <DishImage item={s.dish} sizes="200px" className="h-full w-full" />
              </span>
            )}
          </li>
        ))}
      </ul>
      {slides.length > 1 && (
        <div className="mt-3 flex justify-center gap-1.5">
          {slides.map((s, i) => (
            <button key={s.key} type="button" className={`s-dot ${i === at ? 'is-on' : ''}`} aria-label={t('site.hub.slide', { n: i + 1, count: slides.length })} aria-current={i === at} onClick={() => go(i)} />
          ))}
        </div>
      )}
    </div>
  );
}
