import type { Locale } from '@/lib/catalog';
import type { HomeCampaign } from '@/lib/home-campaign';
import styles from './HomeCampaign.module.css';

export const campaignTitles = {
  discover: { ar: 'اكتشف أزياء القاهرة', en: 'Discover Cairo fashion' },
  season: { ar: 'اختار إطلالتك للموسم', en: 'Find your look this season' },
  family: { ar: 'ملابس لكل العيلة', en: 'Style for the whole family' },
};

export const campaignDestinations = {
  men: { ar: 'رجال', en: 'Men' },
  women: { ar: 'نساء', en: 'Women' },
  kids: { ar: 'أطفال', en: 'Kids' },
  stores: { ar: 'المحلات', en: 'Stores' },
};

type BannerProps = { locale: Locale; campaign: HomeCampaign; preview?: boolean };

export function CampaignBanner({ locale, campaign, preview = false }: BannerProps) {
  const title = campaignTitles[campaign.template][locale];
  return (
    <section className={styles.banner} data-palette={campaign.palette} aria-label={title}
      lang={locale} dir={locale === 'ar' ? 'rtl' : 'ltr'}>
      <h2>{title}</h2>
      <div className={styles.tiles}>
        {campaign.tiles.map(tile => {
          const content = <><span aria-hidden="true" data-picture={tile} />{campaignDestinations[tile][locale]}</>;
          return preview
            ? <span className={styles.tile} key={tile}>{content}</span>
            : <a className={styles.tile} key={tile} href={'/' + locale + '/' + tile}>{content}</a>;
        })}
      </div>
    </section>
  );
}
