import { useState, useMemo } from 'react';

export interface FeatureImage {
  id: string;
  title: string;
  description: string;
}

export interface FeatureSection {
  id: string;
  title: string;
  paragraphs: string[];
  link?: { label: string; href: string };
  steps?: string[];
  example?: string;
  image?: FeatureImage;
}

export interface Feature {
  slug: string;
  title: string;
  status: 'current' | 'planned';
  category: string;
  headline: string;
  summary: string;
  eyebrow?: string;
  highlights: string[];
  intro: string[];
  image: FeatureImage;
  sections: FeatureSection[];
  workflow: string[];
  notes?: string[];
  related: string[];
}

interface FeatureDirectoryProps {
  initialFeatures: Feature[];
}

export const FeatureDirectory = ({ initialFeatures }: FeatureDirectoryProps) => {
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState<'all' | 'current' | 'planned'>('all');
  const [category, setCategory] = useState<string>('all');

  const categories = useMemo(() => {
    return Array.from(new Set(initialFeatures.map(f => f.category)));
  }, [initialFeatures]);

  const filteredFeatures = useMemo(() => {
    const query = search.trim().toLowerCase();
    return initialFeatures.filter(feature => {
      const matchesStatus = status === 'all' || feature.status === status;
      const matchesCategory = category === 'all' || feature.category === category;
      const searchText = [
        feature.title,
        feature.summary,
        feature.category,
        ...feature.highlights
      ].join(' ').toLowerCase();
      const matchesSearch = !query || searchText.includes(query);
      return matchesStatus && matchesCategory && matchesSearch;
    });
  }, [initialFeatures, search, status, category]);

  const currentFeatures = filteredFeatures.filter(f => f.status === 'current');
  const plannedFeatures = filteredFeatures.filter(f => f.status === 'planned');

  return (
    <div className="wrap feature-directory">
      <div className="feature-directory-heading">
        <div>
          <span className="eyebrow">FIND YOUR WORKFLOW</span>
          <h2>Everything, <span className="serif">in context.</span></h2>
        </div>
        <p>Open any feature for capabilities, practical steps, examples, and image slots.</p>
      </div>

      <div className="feature-controls">
        <label className="feature-search">
          <span>Search features</span>
          <input
            type="search"
            aria-label="Search features"
            placeholder="Try “templates”, “models”, or “exports”…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </label>

        <div className="feature-filter-row" role="group" aria-label="Feature status">
          {([
            ['all', 'All features'],
            ['current', 'In the project'],
            ['planned', 'Planned']
          ] as const).map(([val, label]) => (
            <button
              key={val}
              type="button"
              data-status-filter={val}
              aria-pressed={status === val}
              onClick={() => setStatus(val)}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="feature-categories" role="group" aria-label="Feature category">
          <button
            type="button"
            data-category-filter="all"
            aria-pressed={category === 'all'}
            onClick={() => setCategory('all')}
          >
            Every category
          </button>
          {categories.map(cat => (
            <button
              key={cat}
              type="button"
              data-category-filter={cat}
              aria-pressed={category === cat}
              onClick={() => setCategory(cat)}
            >
              {cat}
            </button>
          ))}
        </div>

        <p className="feature-results" role="status" aria-live="polite">
          {filteredFeatures.length} {filteredFeatures.length === 1 ? 'feature' : 'features'} found
        </p>
      </div>

      {currentFeatures.length > 0 && (
        <section data-feature-group aria-labelledby="current-title">
          <div className="feature-group-heading">
            <h2 id="current-title">In the project</h2>
            <p>Capabilities implemented in the current desktop and terminal project. Build it from source today; ready-made installers are not out yet.</p>
          </div>
          <div className="feature-grid">
            {currentFeatures.map((feature, idx) => (
              <a
                key={feature.slug}
                className="feature-card"
                href={`/features/${feature.slug}/`}
                data-feature-card
                data-status={feature.status}
                data-category={feature.category}
              >
                <div className="feature-card-top">
                  <span>{String(idx + 1).padStart(2, '0')} / {feature.category}</span>
                  <span className={`feature-status ${feature.status === 'planned' ? 'feature-status--planned' : ''}`}>
                    {feature.status === 'planned' ? 'Planned' : 'In the project'}
                  </span>
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.summary}</p>
                <ul>
                  {feature.highlights.slice(0, 3).map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
                <span className="feature-card-link">
                  Explore {feature.title.toLowerCase()} <span aria-hidden="true">↗</span>
                </span>
              </a>
            ))}
          </div>
        </section>
      )}

      {plannedFeatures.length > 0 && (
        <section data-feature-group aria-labelledby="planned-title">
          <div className="feature-group-heading">
            <h2 id="planned-title">On the horizon</h2>
            <p>Product directions, with no release date or availability promise.</p>
          </div>
          <div className="feature-grid">
            {plannedFeatures.map((feature, idx) => (
              <a
                key={feature.slug}
                className="feature-card"
                href={`/features/${feature.slug}/`}
                data-feature-card
                data-status={feature.status}
                data-category={feature.category}
              >
                <div className="feature-card-top">
                  <span>{String(currentFeatures.length + idx + 1).padStart(2, '0')} / {feature.category}</span>
                  <span className={`feature-status ${feature.status === 'planned' ? 'feature-status--planned' : ''}`}>
                    {feature.status === 'planned' ? 'Planned' : 'In the project'}
                  </span>
                </div>
                <h3>{feature.title}</h3>
                <p>{feature.summary}</p>
                <ul>
                  {feature.highlights.slice(0, 3).map((h, i) => (
                    <li key={i}>{h}</li>
                  ))}
                </ul>
                <span className="feature-card-link">
                  Explore {feature.title.toLowerCase()} <span aria-hidden="true">↗</span>
                </span>
              </a>
            ))}
          </div>
        </section>
      )}

      {filteredFeatures.length === 0 && (
        <p className="feature-empty">No features match those filters. Try a broader search or another category.</p>
      )}
    </div>
  );
};

