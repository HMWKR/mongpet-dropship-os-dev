/**
 * R29 — NaverDatalabTrendAdapter 가공 결과 검증 (라이브 종합).
 *
 * 사용: cd C:/Users/jusan/Desktop/mongpet-dropship-os-dev && npx tsx --env-file=.env server/scripts/verify-naver-datalab.ts
 */
import { getTrendAdapter } from '../src/lib/trends/factory.js';

async function main() {
  const adapter = getTrendAdapter();
  console.log('=== NaverDatalabTrendAdapter 가공 결과 ===');
  console.log('Adapter source:', adapter.source);
  console.log('');

  const keywords = [
    { keyword: '강아지 패딩', category: 'DOG/APPAREL/WINTER' },
    { keyword: '강아지 하네스', category: 'DOG/HARNESS' },
    { keyword: '강아지 우비', category: 'DOG/APPAREL/RAIN' },
  ];

  for (const { keyword, category } of keywords) {
    console.log(`>>> fetchTrend("${keyword}", "${category}")`);
    const result = await adapter.fetchTrend(keyword, category);
    if (!result) {
      console.log('  → null (실패)');
      continue;
    }
    console.log(`  keyword: ${result.keyword}`);
    console.log(`  trendScore (0~1): ${result.trendScore.toFixed(4)}`);
    console.log(`  momentum (0~1): ${result.momentum.toFixed(4)}`);
    console.log(`  seasonality (0~1): ${result.seasonality.toFixed(4)}`);
    console.log(`  nextPeakMonth: ${result.nextPeakMonth ?? '(시즌성 약함)'}`);
    console.log(`  monthly summary (max → ${Math.max(...result.monthly.map((m) => m.volume)).toFixed(2)}, recent → ${result.monthly.slice(-3).map((m) => m.volume.toFixed(2)).join(', ')})`);
    console.log('');
  }
}

main().catch((err) => {
  console.error('FAIL:', err);
  process.exit(1);
});
