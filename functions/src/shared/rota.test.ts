import { cookRota } from './rota.js';

describe('cookRota', () => {
  const today = '2026-12-20';

  it('picks whoever cooked least in the last four weeks', () => {
    const history = [
      { date: '2026-12-18', cookId: 'asha' },
      { date: '2026-12-15', cookId: 'asha' },
      { date: '2026-12-16', cookId: 'ben' },
    ];
    expect(cookRota(['asha', 'ben', 'chen'], history, today).map((t) => [t.uid, t.count])).toEqual([
      ['chen', 0],
      ['ben', 1],
      ['asha', 2],
    ]);
  });

  it('breaks a tie by who cooked longest ago', () => {
    const history = [
      { date: '2026-12-19', cookId: 'asha' },
      { date: '2026-12-10', cookId: 'ben' },
    ];
    expect(cookRota(['asha', 'ben'], history, today)[0]?.uid).toBe('ben');
  });

  it('ignores old meals, future meals, tonight and people not eating in', () => {
    const history = [
      { date: '2026-11-01', cookId: 'ben' },
      { date: '2026-12-20', cookId: 'ben' },
      { date: '2026-12-25', cookId: 'ben' },
      { date: '2026-12-19', cookId: 'chen' },
    ];
    expect(cookRota(['ben', 'asha'], history, today)).toEqual([
      { uid: 'ben', count: 0, last: null },
      { uid: 'asha', count: 0, last: null },
    ]);
  });
});
