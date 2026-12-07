import BackLink from '@/components/BackLink';
import { menuPayload } from '@/server/store';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Photo credits · Vinanti' };

export default function Credits() {
  const { items } = menuPayload();
  // Several dishes share one representative photo; list each photo once with the dishes it illustrates.
  const bySrc = new Map<string, { credit: NonNullable<NonNullable<(typeof items)[number]['photo']>['credit']>; dishes: string[] }>();
  for (const item of items) {
    const credit = item.photo?.credit;
    if (!item.photo || !credit) continue;
    const entry = bySrc.get(item.photo.src) ?? { credit, dishes: [] };
    entry.dishes.push(item.name);
    bySrc.set(item.photo.src, entry);
  }

  return (
    <main className="guest credits">
      <BackLink>Back to the menu</BackLink>
      <h1>Photo credits</h1>
      <p className="muted">
        The representative dish photos come from Wikimedia Commons under Creative Commons licenses, cropped to fit the
        menu. Photos the restaurant uploads itself aren’t listed.
      </p>
      <ul>
        {[...bySrc].map(([src, { credit, dishes }]) => (
          <li key={src}>
            <strong>{dishes.slice(0, 3).join(', ')}{dishes.length > 3 ? ` and ${dishes.length - 3} more` : ''}</strong>
            <span>
              Photo by {credit.creator || 'unknown'} ·{' '}
              <a href={credit.url} target="_blank" rel="noreferrer">
                {credit.license}
              </a>
            </span>
          </li>
        ))}
      </ul>
    </main>
  );
}
