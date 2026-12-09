import { useState, type FormEvent } from 'react';
import { Link } from 'react-router';
import { useMutation } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { ArrowRight, CalendarCheck, Check, ChevronDown, Loader2, MessageCircle, Phone } from 'lucide-react';
import { api, ApiError } from '@/lib/api';
import { cleanPhoneInput } from '@/lib/format';
import { telHref, useLocalized, useSiteGallery, useSiteMenu } from '../data';
import { FoodTypeMark, SiteImg } from '../components/bits';
import { AddButton } from '../order/AddToCart';
import { PREVIEW } from '../preview';
import type { MenuCategory, MenuItem, SiteData } from '../types';
import { useDishPrice, FavButton } from './DishCard';
import { DishImage, Spice, themeStyle } from './primitives';
import { useTilt } from './motion';

const delay = (i: number) => ({ ['--i' as string]: i });

/** The one dish the home page puts in the spotlight: the chef's special with a photo, else a bestseller with a photo. */
export function spotlightPick(menu: MenuCategory[] | undefined): MenuItem | null {
  const items = (menu ?? []).flatMap((c) => c.items).filter((i) => i.is_available && i.image);
  return items.find((i) => i.is_chefs_special) ?? items.find((i) => i.is_bestseller) ?? null;
}

/** Chef's pick: one dish, large and editorial (photo, story, spice, live price, add to order). */
export function Spotlight({ site }: { site: SiteData }) {
  const { t } = useTranslation();
  const l = useLocalized();
  const { data: menu } = useSiteMenu();
  const price = useDishPrice();
  const tilt = useTilt<HTMLDivElement>(6);
  const item = spotlightPick(menu);
  if (!site.has_menu || !item) return null;
  const name = l(item, 'name') ?? item.name;
  const text = l(item, 'description');
  const arch = themeStyle(site).imageMask === 'arch';
  return (
    <section className="s-section s-spot" aria-labelledby="spot-title">
      <div className="s-wrap s-grid items-center gap-y-10">
        <div className="s-reveal col-span-4 md:col-span-6 lg:col-span-5 lg:col-start-2">
          <div ref={tilt} className={`s-spot-photo ${arch ? 'is-arch' : ''}`}>
            <DishImage item={item} className="aspect-[4/5] w-full" />
            <span className="s-glare" aria-hidden="true" />
            <FavButton item={item} className="s-dish-fav" />
          </div>
        </div>
        <div className="col-span-4 md:col-span-6 lg:col-span-5 lg:col-start-8">
          <p className="s-reveal s-eyebrow">{item.is_chefs_special ? t('site.luxe.chefsPick') : t('site.luxe.favourite')}</p>
          <h2 id="spot-title" className="s-reveal s-spot-title mt-4" style={delay(1)}>
            {name}
          </h2>
          {text && (
            <p className="s-reveal s-spot-text mt-5" style={delay(2)}>
              {text}
            </p>
          )}
          <div className="s-reveal mt-6 flex flex-wrap items-center gap-x-5 gap-y-2" style={delay(3)}>
            <span className="flex items-center gap-2">
              <FoodTypeMark type={item.food_type} />
              <Spice level={item.spice_level} />
            </span>
            <span className="s-spot-price">{price(item)}</span>
          </div>
          <div className="s-reveal mt-8 flex flex-wrap items-center gap-3" style={delay(4)}>
            <AddButton item={item} label={t('site.luxe.addToOrder')} />
            <Link to="/menu" className="s-link inline-flex min-h-11 items-center gap-2">
              {t('site.fullMenu')}
              <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </Link>
          </div>
        </div>
      </div>
    </section>
  );
}

const MOMENTS = ['family', 'celebrate', 'quiet'] as const;

/** "Made for every occasion": three tall photos from the restaurant's own gallery, leading to a table booking. */
export function Moments({ site }: { site: SiteData }) {
  const { t } = useTranslation();
  const { data } = useSiteGallery(site.has_gallery);
  const c = site.content.contact;
  const online = !!site.reservations?.enabled;
  const photos = (data ?? []).filter((g) => g.image);
  // Interior shots first, then anything else; three different photos or no section.
  const picks = [...photos.filter((g) => g.category === 'interior'), ...photos.filter((g) => g.category !== 'interior')].slice(0, 3);
  if (picks.length < 3 || site.business_type === 'cloud_kitchen' || (!online && !c.phone)) return null;
  return (
    <section className="s-section s-moments" aria-labelledby="moments-title">
      <div className="s-wrap">
        <div className="mx-auto max-w-2xl text-center">
          <p className="s-reveal s-eyebrow">{t('site.luxe.momentsEyebrow')}</p>
          <h2 id="moments-title" className="s-reveal s-h2 mt-3" style={delay(1)}>
            {t('site.luxe.momentsTitle')}
          </h2>
        </div>
        <ul className="s-moments-grid mt-10 md:mt-14">
          {MOMENTS.map((k, i) => (
            <li key={k} className="s-reveal s-moment" style={delay(i)}>
              <SiteImg image={picks[i].image!} alt={picks[i].alt_text || t(`site.luxe.moment.${k}.title`)} sizes="(min-width: 768px) 33vw, 85vw" className="s-moment-img" />
              <div className="s-moment-body">
                <span className="s-moment-n" aria-hidden="true">0{i + 1}</span>
                <h3 className="s-moment-title">{t(`site.luxe.moment.${k}.title`)}</h3>
                <p className="s-moment-text">{t(`site.luxe.moment.${k}.text`)}</p>
              </div>
            </li>
          ))}
        </ul>
        <div className="s-reveal mt-10 flex justify-center">
          {online ? (
            <Link to="/reserve" className="s-btn s-btn-primary">
              <CalendarCheck className="h-4 w-4" aria-hidden="true" />
              {t('site.reserveOnline')}
            </Link>
          ) : (
            <a href={telHref(c.phone!)} className="s-btn s-btn-primary">
              <Phone className="h-4 w-4" aria-hidden="true" />
              {t('site.reserveCall')}
            </a>
          )}
        </div>
      </div>
    </section>
  );
}

/** "Scroll down" cue at the foot of a full-screen hero. */
export function ScrollCue() {
  const { t } = useTranslation();
  return (
    <button type="button" className="s-scroll-cue" onClick={() => window.scrollBy({ top: window.innerHeight * 0.8, behavior: document.documentElement.matches('[data-reduce-motion]') ? 'auto' : 'smooth' })} aria-label={t('site.luxe.scrollDown')}>
      <span className="s-scroll-mouse" aria-hidden="true" />
      <ChevronDown className="h-4 w-4" aria-hidden="true" />
    </button>
  );
}

/** Footer sign-up: offers on WhatsApp (same list as the exit pop-up; the guest says yes by joining). */
export function FooterNewsletter({ site }: { site: SiteData }) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const join = useMutation<unknown, ApiError>({ mutationFn: () => api.post('/site/subscribe', { name: name.trim(), phone }) });
  if (PREVIEW) return null;
  const submit = (e: FormEvent) => {
    e.preventDefault();
    join.mutate();
  };
  const err = join.error?.errors?.name?.[0] ?? join.error?.errors?.phone?.[0] ?? (join.isError && !join.error.errors ? join.error.message : null);
  return (
    <div className="s-news">
      <div className="s-news-copy">
        <span className="s-news-icon" aria-hidden="true">
          <MessageCircle className="h-5 w-5" />
        </span>
        <div>
          <h2 className="s-news-title">{t('site.luxe.newsTitle')}</h2>
          <p className="s-small s-muted mt-1">{t('site.luxe.newsText', { name: site.name })}</p>
        </div>
      </div>
      {join.isSuccess ? (
        <p role="status" className="s-news-done">
          <Check className="h-5 w-5" aria-hidden="true" />
          {t('site.exit.thanksText')}
        </p>
      ) : (
        <form className="s-news-form" onSubmit={submit} noValidate>
          <label className="sr-only" htmlFor="news-name">{t('site.exit.name')}</label>
          <input id="news-name" value={name} onChange={(e) => setName(e.target.value)} className="s-input" placeholder={t('site.exit.name')} autoComplete="given-name" maxLength={80} />
          <label className="sr-only" htmlFor="news-phone">{t('site.exit.phone')}</label>
          <input id="news-phone" type="tel" inputMode="tel" autoComplete="tel-national" value={phone} onChange={(e) => setPhone(cleanPhoneInput(e.target.value))} className="s-input" placeholder="98765 43210" />
          <button type="submit" className="s-btn s-btn-primary" disabled={join.isPending || name.trim().length < 2 || phone.replace(/\D/g, '').length < 10}>
            {join.isPending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
            {t('site.exit.join')}
          </button>
          {err && <p role="alert" className="s-news-err">{err}</p>}
          <p className="s-small s-muted s-news-consent">{t('site.exit.consent')}</p>
        </form>
      )}
    </div>
  );
}
