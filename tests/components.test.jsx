// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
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
    render(<TeamBadge name="Chelsea FC" logo="https://images.example.test/chelsea.svg" />);
    expect(screen.getByRole('img').getAttribute('src')).toBe('https://images.example.test/chelsea.svg');
  });

  it('falls back to initials after an image load error', () => {
    render(<TeamBadge name="Chelsea FC" logo="https://images.example.test/broken.svg" />);
    fireEvent.error(screen.getByRole('img'));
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
