import { test, expect } from '@playwright/test';

const fixtures = [
  {
    id: 'e2e-epl-1',
    sport: 'Football',
    eventName: 'Arsenal vs Chelsea',
    league: 'English Premier League',
    homeTeam: 'Arsenal',
    awayTeam: 'Chelsea',
    homeTeamLogo: 'https://images.example.test/arsenal.svg',
    awayTeamLogo: 'https://images.example.test/chelsea.svg',
    homeScore: '2',
    awayScore: '1',
    status: 'Final',
    progress: '',
    date: '2026-12-08',
    time: '19:00:00',
    timestamp: '2026-12-08T19:00:00Z',
    venue: 'Emirates Stadium',
    country: 'England',
    thumbnail: 'https://images.example.test/arsenal-chelsea.jpg',
    dataSource: 'ESPN',
    isLive: false
  },
  {
    id: 'e2e-ucl-1',
    sport: 'Football',
    eventName: 'Real Madrid vs Bayern Munich',
    league: 'UEFA Champions League',
    homeTeam: 'Real Madrid',
    awayTeam: 'Bayern Munich',
    homeTeamLogo: '',
    awayTeamLogo: '',
    homeScore: null,
    awayScore: null,
    status: 'Scheduled',
    progress: '',
    date: '2026-12-08',
    time: '20:00:00',
    timestamp: '2026-12-08T20:00:00Z',
    venue: 'Santiago Bernabéu',
    country: 'Spain',
    thumbnail: '',
    dataSource: 'TheSportsDB',
    isLive: false
  },
  {
    id: 'e2e-nba-1',
    sport: 'Basketball',
    eventName: 'Lakers vs Celtics',
    league: 'NBA',
    homeTeam: 'Los Angeles Lakers',
    awayTeam: 'Boston Celtics',
    homeTeamLogo: '',
    awayTeamLogo: '',
    homeScore: '98',
    awayScore: '95',
    status: 'Final',
    progress: '',
    date: '2026-12-08',
    time: '21:00:00',
    timestamp: '2026-12-08T21:00:00Z',
    venue: 'Crypto.com Arena',
    country: 'United States',
    thumbnail: '',
    dataSource: 'ESPN',
    isLive: false
  }
];

async function mockSportsApi(page) {
  await page.route('**/api/events**', async route => {
    const url = new URL(route.request().url());
    const sport = url.searchParams.get('sport') || 'All';
    const filtered = sport === 'All' ? fixtures : fixtures.filter(item => item.sport === sport);
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({
        provider: 'Playwright fixture provider',
        date: url.searchParams.get('date') || '2026-12-08',
        updatedAt: '2026-12-08T12:00:00Z',
        events: filtered,
        liveCount: 0,
        sportResults: [
          { sport: 'Football', available: true, eventCount: 2 },
          { sport: 'Basketball', available: true, eventCount: 1 }
        ],
        failedSources: [],
        staleData: false,
        diagnostics: { successfulFeeds: 2, requestedFeeds: 2 },
        coverageNote: 'Playwright mock data used for browser interaction testing.'
      })
    });
  });
}

test.beforeEach(async ({ page }) => {
  await mockSportsApi(page);
  await page.goto('/');
});

test('home and navigation render without browser errors', async ({ page }) => {
  await expect(page.getByRole('heading', { name: 'Every game. One destination.' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sports', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Scores', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Highlights', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Live TV', exact: true })).toBeVisible();
});

test('sports and league filters show the selected competition', async ({ page }) => {
  await page.getByRole('button', { name: 'Sports', exact: true }).click();
  await expect(page.getByText('Arsenal', { exact:true })).toBeVisible();
  await expect(page.getByText('Los Angeles Lakers', { exact:true })).toBeVisible();

  await page.getByLabel('Filter by sport').selectOption('Football');
  await expect(page.getByText('Arsenal', { exact:true })).toBeVisible();
  await expect(page.getByText('Los Angeles Lakers', { exact:true })).toHaveCount(0);

  await page.getByLabel('Filter by league').selectOption('UEFA Champions League');
  await expect(page.getByText('Real Madrid', { exact:true })).toBeVisible();
  await expect(page.getByText('Bayern Munich', { exact:true })).toBeVisible();
  await expect(page.getByText('Arsenal', { exact:true })).toHaveCount(0);
});

test('match details show teams, score, venue and source', async ({ page }) => {
  await page.getByRole('button', { name: 'Sports', exact: true }).click();
  const card = page.locator('.event-card').filter({ hasText: 'Arsenal' });
  await card.getByRole('button', { name: 'Details', exact:true }).click();

  const dialog = page.getByRole('dialog', { name: 'Match details' });
  await expect(dialog).toBeVisible();
  await expect(dialog.getByText('Emirates Stadium')).toBeVisible();
  await expect(dialog.getByText('ESPN')).toBeVisible();
  await expect(dialog.getByText('2 – 1')).toBeVisible();
  await expect(dialog.getByText('Arsenal')).toBeVisible();
  await expect(dialog.getByText('Chelsea')).toBeVisible();
  await dialog.getByRole('button', { name: 'Close details' }).click();
  await expect(dialog).toHaveCount(0);
});

test('highlights screen explains when no authorised provider is configured', async ({ page }) => {
  await page.route('**/api/highlights', route => route.fulfill({
    status: 200,
    contentType: 'application/json',
    body: JSON.stringify({
      configured: false,
      provider: '',
      highlights: [],
      message: 'No authorised highlights provider has been configured yet.'
    })
  }));

  await page.getByRole('button', { name: 'Highlights', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Sports highlights' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'No highlights provider connected' })).toBeVisible();
  await expect(page.getByText(/No authorised highlights provider has been configured yet/)).toBeVisible();
});

test('playlist import opens the player with quality and PiP controls', async ({ page }) => {
  await page.getByRole('button', { name: 'Live TV', exact: true }).click();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'test-playlist.m3u',
    mimeType: 'audio/x-mpegurl',
    buffer: Buffer.from(
      '#EXTM3U\n#EXTINF:-1 group-title="Sports",Test Sports Channel\nhttps://media.example.test/live/master.m3u8\n'
    )
  });

  await expect(page.getByText('Test Sports Channel')).toBeVisible();
  await page.getByRole('button', { name: 'Play', exact:true }).click();
  await expect(page.locator('.modal h2')).toHaveText('Test Sports Channel');
  await expect(page.getByLabel('Playback quality')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Picture-in-Picture' })).toBeVisible();
  await page.getByRole('button', { name: 'Close player' }).click();
  await expect(page.locator('.modal')).toHaveCount(0);
});

test('data saver can be toggled from the sidebar', async ({ page }) => {
  const saver = page.locator('.saver');
  await expect(saver).toContainText('OFF');
  await saver.click();
  await expect(saver).toContainText('ON');
});
