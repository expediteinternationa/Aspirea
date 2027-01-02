'use client';

import Link from 'next/link';
import { useRef, useState } from 'react';
import { projectDetails, projects as staticProjects } from '@/data/site';
import { unwrapList, useCmsSection } from '@/lib/cms-content';
import type { Category, Project } from '@/types';

type FilterValue = 'all' | Lowercase<Category>;

const filters: { label: string; value: FilterValue }[] = [
  { label: 'All projects', value: 'all' },
  { label: 'Residential', value: 'residential' },
  { label: 'Corporate', value: 'corporate' },
  { label: 'Commercial', value: 'commercial' },
  { label: 'Industrial', value: 'industrial' },
  { label: 'Institutional', value: 'institutional' },
];

const categoryKey = (project: Project): Lowercase<Category> => project.category.toLowerCase() as Lowercase<Category>;

export function ProjectGallery({ variant = 'slider' }: { variant?: 'slider' | 'grid' }) {
  const [filter, setFilter] = useState<FilterValue>('all');
  const trackRef = useRef<HTMLDivElement>(null);
  const isSlider = variant === 'slider';
  const projectsRaw = useCmsSection<unknown>('projects', 'projectList', { items: staticProjects });
  const projects = unwrapList<Project>(projectsRaw, 'items', staticProjects);
  const visibleProjects = projects.filter((project) => filter === 'all' || categoryKey(project) === filter);

  function scrollBehavior(): ScrollBehavior {
    if (typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return 'auto';
    }
    return 'smooth';
  }

  function selectFilter(value: FilterValue) {
    setFilter(value);
    trackRef.current?.scrollTo({ left: 0, behavior: scrollBehavior() });
  }

  function scrollProjects(direction: number) {
    const track = trackRef.current;
    if (!track) return;

    track.scrollBy({
      left: direction * track.clientWidth * 0.72,
      behavior: scrollBehavior(),
    });
  }

  return (
    <div className={isSlider ? 'project-gallery' : 'project-gallery project-gallery-grid'}>
      <div className="project-content-heading">
        <div className="project-controls">
          <div className="project-filters" role="group" aria-label="Filter projects">
            {filters.map((item) => (
              <button
                className={`filter-button${filter === item.value ? ' selected' : ''}`}
                type="button"
                key={item.value}
                aria-pressed={filter === item.value}
                onClick={() => selectFilter(item.value)}
              >
                {item.label}
              </button>
            ))}
          </div>
          {isSlider && (
            <div className="slider-buttons">
              <button className="slider-button" type="button" onClick={() => scrollProjects(-1)} aria-label="Scroll projects left">←</button>
              <button className="slider-button" type="button" onClick={() => scrollProjects(1)} aria-label="Scroll projects right">→</button>
            </div>
          )}
        </div>
      </div>
      <div className={isSlider ? 'project-track' : 'project-grid'} ref={trackRef}>
        {visibleProjects.map((project) => (
          <Link className="project-card" href={`/projects/${project.slug}`} key={project.slug} aria-label={`View ${project.name} project details`}>
            <div className="project-image" style={{ backgroundImage: `url("${project.image}")` }} role="img" aria-label={`${project.name} — ${project.category} project`} />
            <div className="project-meta">
              <span className="project-tag">{project.category}</span>
              <h3>{project.name}</h3>
              <p>{projectDetails(project)}</p>
              {(project.status || project.sqft) && (
              <p className="project-stats">{[project.status, project.sqft].filter(Boolean).join(' · ')}</p>
              )}
            </div>
          </Link>
        ))}
        {visibleProjects.length === 0 && <p className="project-empty">No projects in this category yet.</p>}
      </div>
    </div>
  );
}
