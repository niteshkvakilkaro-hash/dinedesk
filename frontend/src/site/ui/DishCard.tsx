import { useTranslation } from 'react-i18next';
import { Heart } from 'lucide-react';
import { useFavourites } from '../favourites';
import { useLocalized } from '../data';
import { FoodTypeMark } from '../components/bits';
import { AddButton } from '../order/AddToCart';
import { useMoney } from '../ordering';
import type { MenuItem } from '../types';
import { useTilt } from './motion';
import { DishImage, Spice } from './primitives';

/** Lowest price a dish can be ordered at ("from ₹240" when it has sizes). */
export function useDishPrice() {
  const { t } = useTranslation();
  const money = useMoney();
  return (item: MenuItem) => {
    const sizes = item.variants.filter((v) => v.is_available);
    if (sizes.length > 1) return t('site.priceFrom', { price: money(Math.min(...sizes.map((v) => Number(v.price)))) });
    return money(sizes[0]?.price ?? item.price);
  };
}

/** "Contains: dairy, nuts" from what the restaurant has listed. */
export function Allergens({ item, className = '' }: { item: MenuItem; className?: string }) {
  const { t } = useTranslation();
  if (!item.allergens?.length) return null;
  return <p className={`s-small s-muted ${className}`}>{t('site.contains', { list: item.allergens.map((a) => t(`site.allergen.${a}`)).join(', ') })}</p>;
}

function Tags({ item }: { item: MenuItem }) {
  const { t } = useTranslation();
  const diets = item.diet_tags ?? [];
  if (!item.is_bestseller && !item.is_chefs_special && !diets.length) return null;
  return (
    <span className="flex flex-wrap gap-1.5">
      {item.is_chefs_special && <span className="s-badge">{t('site.chefsSpecial')}</span>}
      {item.is_bestseller && <span className="s-badge s-badge-outline">{t('site.bestseller')}</span>}
      {diets.map((d) => (
        <span key={d} className="s-badge s-badge-outline">
          {t(`site.diet.${d}`)}
        </span>
      ))}
    </span>
  );
}

/** Heart on a dish: saved in this browser, shown first under "Favourites" on the menu. */
export function FavButton({ item, className = '' }: { item: MenuItem; className?: string }) {
  const { t } = useTranslation();
  const l = useLocalized();
  const on = useFavourites((s) => s.ids.includes(item.id));
  const toggle = useFavourites((s) => s.toggle);
  return (
    <button type="button" className={`s-fav ${on ? 'is-on' : ''} ${className}`} aria-pressed={on} onClick={() => toggle(item.id)} aria-label={on ? t('site.fav.remove', { name: l(item, 'name') ?? item.name }) : t('site.fav.add', { name: l(item, 'name') ?? item.name })}>
      <Heart className="h-[18px] w-[18px]" aria-hidden="true" />
    </button>
  );
}

/** The dish's one badge on its photo: chef's special first, then bestseller. */
function PhotoBadge({ item }: { item: MenuItem }) {
  const { t } = useTranslation();
  if (item.is_chefs_special) return <span className="s-photo-badge is-special">{t('site.chefsSpecial')}</span>;
  if (item.is_bestseller) return <span className="s-photo-badge">{t('site.bestseller')}</span>;
  return null;
}

/** Food-app dish card: photo inset with its badge and a heart, name, short line, price and a round add button. */
export function DishCard({ item, index = 0 }: { item: MenuItem; index?: number }) {
  const { t } = useTranslation();
  const l = useLocalized();
  const price = useDishPrice();
  const tilt = useTilt<HTMLElement>();
  const name = l(item, 'name') ?? item.name;
  return (
    <div className="s-reveal s-zoom h-full" style={{ ['--i' as string]: index % 3 }}>
      <article ref={tilt} className="s-card s-card-hover s-dish flex h-full flex-col overflow-hidden">
        <div className="s-dish-photo">
          <DishImage item={item} className="aspect-[4/3] w-full" />
          <PhotoBadge item={item} />
          <FavButton item={item} className="s-dish-fav" />
        </div>
        <div className="flex flex-1 flex-col gap-1.5 px-4 pb-4 pt-3">
          <h3 className="s-dish-title flex items-start gap-2">
            <FoodTypeMark type={item.food_type} className="mt-1" />
            <span className="line-clamp-2">{name}</span>
          </h3>
          {l(item, 'description') && <p className="s-small s-muted line-clamp-1">{l(item, 'description')}</p>}
          <div className="mt-auto flex items-center justify-between gap-3 pt-2">
            <span className="flex items-center gap-2">
              <span className="s-price text-lg">{price(item)}</span>
              <Spice level={item.spice_level} />
            </span>
            {item.is_available ? <AddButton item={item} round /> : <span className="s-small s-muted">{t('site.unavailable')}</span>}
          </div>
        </div>
      </article>
    </div>
  );
}

/** Menu row, food-app style: name, price and description on the start side; the photo on the end side with "+ Add" over its lower edge and a heart. */
export function DishRow({ item, index = 0 }: { item: MenuItem; index?: number }) {
  const { t } = useTranslation();
  const l = useLocalized();
  const price = useDishPrice();
  const name = l(item, 'name') ?? item.name;
  const hasTags = item.is_bestseller || item.is_chefs_special || !!item.diet_tags?.length || !!item.spice_level;
  const add = item.is_available ? <AddButton item={item} className="s-row-add" /> : <span className="s-small font-semibold">{t('site.unavailable')}</span>;
  return (
    <li className={`s-reveal s-dish-row flex gap-4 py-5 ${item.is_available ? '' : 'opacity-60'}`} style={{ ['--i' as string]: Math.min(index, 4) }}>
      <div className="flex min-w-0 flex-1 flex-col gap-1.5">
        <div className="flex items-start gap-2">
          <FoodTypeMark type={item.food_type} className="mt-1" />
          <h3 className="s-dish-name min-w-0 break-words">{name}</h3>
        </div>
        <span className="s-price">{price(item)}</span>
        {hasTags && (
          <div className="flex flex-wrap items-center gap-2">
            <Tags item={item} />
            <Spice level={item.spice_level} />
          </div>
        )}
        {l(item, 'description') && <p className="s-small s-muted line-clamp-2 sm:line-clamp-3">{l(item, 'description')}</p>}
        <Allergens item={item} />
      </div>
      <div className="s-row-photo relative shrink-0">
        <DishImage item={item} sizes="128px" className="h-28 w-28 sm:h-32 sm:w-32" />
        <FavButton item={item} className="s-row-fav" />
        <div className="s-row-add-wrap">{add}</div>
      </div>
    </li>
  );
}
