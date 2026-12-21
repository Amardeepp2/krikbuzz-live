/**
 * Consistent demo team rosters for autonomous match simulation.
 * Batting order starts from index 0; bowling rotation selects from `bowlers`.
 */
export const DEFAULT_ROSTERS = Object.freeze({
  teamA: Object.freeze({
    name: 'Mumbai Mavericks',
    batters: Object.freeze([
      'A. Sharma',
      'R. Verma',
      'S. Iyer',
      'K. Nair',
      'H. Patel',
      'D. Karthik',
      'P. Deshmukh',
      'M. Joshi',
      'T. Kulkarni',
      'A. Khan',
      'V. Chahar',
    ]),
    bowlers: Object.freeze([
      'V. Chahar',
      'A. Khan',
      'T. Kulkarni',
      'H. Patel',
      'M. Joshi',
    ]),
  }),
  teamB: Object.freeze({
    name: 'Chennai Challengers',
    batters: Object.freeze([
      'R. Gaikwad',
      'D. Conway',
      'A. Rahane',
      'S. Dube',
      'R. Jadeja',
      'M. Ali',
      'S. Curran',
      'D. Chahar',
      'M. Pathirana',
      'S. Thakur',
      'T. Deshpande',
    ]),
    bowlers: Object.freeze([
      'D. Chahar',
      'M. Pathirana',
      'S. Thakur',
      'R. Jadeja',
      'T. Deshpande',
    ]),
  }),
});

export function getInningsTeams(match, innings) {
  const teamAName = match?.teamA || DEFAULT_ROSTERS.teamA.name;
  const teamBName = match?.teamB || DEFAULT_ROSTERS.teamB.name;

  const rosterA = {
    name: teamAName,
    batters: DEFAULT_ROSTERS.teamA.batters,
    bowlers: DEFAULT_ROSTERS.teamA.bowlers,
  };
  const rosterB = {
    name: teamBName,
    batters: DEFAULT_ROSTERS.teamB.batters,
    bowlers: DEFAULT_ROSTERS.teamB.bowlers,
  };

  if (innings === 1) {
    return { batting: rosterA, bowling: rosterB };
  }
  return { batting: rosterB, bowling: rosterA };
}
