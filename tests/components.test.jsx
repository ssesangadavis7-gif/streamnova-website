// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';

// Keep browser-only playback engines out of component-render tests.
vi.mock('hls.js', () => ({ default: { isSupported: () => false } }));
vi.mock('dashjs', () => ({ default: { MediaPlayer: { create: () => ({}) } } }));

import { EventCard, TeamBadge } from '../src/App.jsx';

afterEach(() => {
  cleanup();
});

const event = {
  id: 'test-event',
  sport: 'Football',
  league: 'English Premier League',
  homeTeam: 'Arsenal FC',
  awayTeam: 'Chelsea FC',
  homeScore: '2',
  awayScore: '1',
  status: 'Live',
  progress: '1st Half',
  date: '2026-12-08',
  timestamp: '2026-12-08T19:00:00Z',
  homeTeamLogo: '',
  awayTeamLogo: ''
};

describe('TeamBadge', () => {
  it('shows team initials when there is no logo URL', () => {
    render(<TeamBadge name="Arsenal FC" logo="" />);
    expect(screen.getByLabelText('Arsenal FC').textContent).toBe('AF');
  });

  it('uses the provided team logo URL', () => {
    const { container } = render(<TeamBadge name="Chelsea FC" logo="https://images.example.test/chelsea.svg" />);
    expect(container.querySelector('img')?.getAttribute('src')).toBe('https://images.example.test/chelsea.svg');
  });

  it('falls back to initials after an image load error', () => {
    const { container } = render(<TeamBadge name="Chelsea FC" logo="https://images.example.test/broken.svg" />);
    const image = container.querySelector('img');
    expect(image).toBeTruthy();
    fireEvent.error(image);
    expect(screen.getByLabelText('Chelsea FC').textContent).toBe('CF');
  });
});

describe('EventCard', () => {
  it('shows teams, scores, status and calls the details and save callbacks', () => {
    const onDetails = vi.fn();
    const onSave = vi.fn();
    render(<EventCard event={event} saved={false} onDetails={onDetails} onSave={onSave} />);

    expect(screen.getByText('Arsenal FC')).toBeTruthy();
    expect(screen.getByText('Chelsea FC')).toBeTruthy();
    expect(screen.getByText('2')).toBeTruthy();
    expect(screen.getByText('1')).toBeTruthy();
    expect(screen.getByText('Live')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Details' }));
    expect(onDetails).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: '♡ Save' }));
    expect(onSave).toHaveBeenCalledTimes(1);
  });
});

describe('EventCard score handling', () => {
  it('shows placeholders when provider scores are missing', () => {
    const eventWithoutScores = { ...event, homeScore: null, awayScore: null };
    render(<EventCard event={eventWithoutScores} saved={false} onDetails={vi.fn()} onSave={vi.fn()} />);
    expect(screen.getAllByText('—')).toHaveLength(2);
  });

  it('does not treat missing score fields as a valid score', () => {
    const eventWithoutScores = { ...event };
    delete eventWithoutScores.homeScore;
    delete eventWithoutScores.awayScore;
    render(<EventCard event={eventWithoutScores} saved={false} onDetails={vi.fn()} onSave={vi.fn()} />);
    expect(screen.getAllByText('—')).toHaveLength(2);
    expect(screen.getByText('vs')).not.toBeTruthy();
  });
});
