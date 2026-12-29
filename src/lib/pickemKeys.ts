/** Shared by the server results route and the client: no browser or database imports here. */

/** "470.l.520731.t.9" -> 9 */
export const yahooTeamId = (key: string) => Number(key.split('.t.')[1]) || 0;

/** A matchup's id, the same however the two teams are ordered: "t2-t9". */
export const matchKey = (teams: { key: string }[]) =>
  teams.map((t) => yahooTeamId(t.key)).sort((a, b) => a - b).map((id) => `t${id}`).join('-');
