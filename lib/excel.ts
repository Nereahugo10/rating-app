import * as XLSX from "xlsx";

type RawPlayer = Record<string, unknown>;

function toNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function pickString(row: RawPlayer, keys: string[]): string {
  for (const key of keys) {
    const value = row[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") {
      return String(value).trim();
    }
  }
  return "";
}

function pickNumber(row: RawPlayer, keys: string[]): number | null {
  for (const key of keys) {
    const value = row[key];
    const parsed = toNumber(value);
    if (parsed !== null) return parsed;
  }
  return null;
}

function mapPosition(position: string): string {
  if (!position) return "OTHER";

  const p = position.split(",")[0].trim().toUpperCase();

  if (["CF", "ST"].includes(p)) return "CF";
  if (["LW", "RW", "LWF", "RWF"].includes(p)) return "WG";
  if (["AMF", "AM", "RAMF", "LAMF"].includes(p)) return "AM";
  if (["CMF", "DMF", "CM", "DM", "RCMF", "LCMF", "RDMF", "LDMF"].includes(p)) return "CM";
  if (["CB", "RCB", "LCB"].includes(p)) return "CB";
  if (["RB", "LB", "RWB", "LWB"].includes(p)) return "FB";

  return "OTHER";
}

function applyNotebookFloor(value: number): number {
  let result = value;
  if (result < 4) result = 4;
  if (result >= 2 && result < 3) result = 4.5;
  if (result >= 3 && result < 4) result = 4.9;
  return Number(result.toFixed(2));
}

function getPandasLikePct10(value: number, values: number[]): number {
  if (values.length === 0) return 4;

  const valid = values.filter((v) => Number.isFinite(v));
  if (valid.length === 0) return 4;

  const less = valid.filter((v) => v < value).length;
  const equal = valid.filter((v) => v === value).length;

  const avgRank = less + (equal + 1) / 2;
  const pct10 = (avgRank / valid.length) * 10;

  return applyNotebookFloor(pct10);
}

function getCommonMetrics(row: RawPlayer) {
  const goals = pickNumber(row, ["Goals"]);
  const goalsPer90 = pickNumber(row, ["Goals per 90"]);
  const xGPer90 = pickNumber(row, ["xG per 90"]);
  const shotsPer90 = pickNumber(row, ["Shots per 90"]);
  const dribblesPer90 = pickNumber(row, ["Dribbles per 90"]);
  const successfulDribblesPct = pickNumber(row, ["Successful dribbles, %"]);
  const assists = pickNumber(row, ["Assists"]);
  const assistsPer90 = pickNumber(row, ["Assists per 90"]);
  const shotAssistsPer90 = pickNumber(row, ["Shot assists per 90"]);
  const aerialDuelsWonPct = pickNumber(row, ["Aerial duels won, %"]);
  const touchesInBoxPer90 = pickNumber(row, ["Touches in box per 90"]);
  const pAdjSlidingTackles = pickNumber(row, ["PAdj Sliding tackles"]);
  const defDuelsWonPct = pickNumber(row, ["Defensive duels won, %"]);
  const interceptionsPer90 = pickNumber(row, ["Interceptions per 90"]);
  const accuratePassesPct = pickNumber(row, ["Accurate passes, %"]);
  const forwardPassesPer90 = pickNumber(row, ["Forward passes per 90"]);
  const passesToFinalThirdPer90 = pickNumber(row, ["Passes to final third per 90"]);
  const progressiveRunsPer90 = pickNumber(row, ["Progressive runs per 90"]);
  const crossesPer90 = pickNumber(row, ["Crosses per 90"]);
  const xAPer90 = pickNumber(row, ["xA per 90"]);
  const passesToPenaltyAreaPer90 = pickNumber(row, ["Passes to penalty area per 90"]);

  const goalsMinusXgEff =
    goalsPer90 !== null && xGPer90 !== null
      ? goalsPer90 - xGPer90 * 10
      : null;

  return {
    goals,
    goalsPer90,
    xGPer90,
    shotsPer90,
    dribblesPer90,
    successfulDribblesPct,
    assists,
    assistsPer90,
    shotAssistsPer90,
    aerialDuelsWonPct,
    touchesInBoxPer90,
    pAdjSlidingTackles,
    defDuelsWonPct,
    interceptionsPer90,
    accuratePassesPct,
    forwardPassesPer90,
    passesToFinalThirdPer90,
    progressiveRunsPer90,
    crossesPer90,
    xAPer90,
    passesToPenaltyAreaPer90,
    goalsMinusXgEff,
  };
}

type BasePlayer = {
  player_name: string;
  team: string;
  position_raw: string;
  position_group: string;
  age: number | null;
  minutes_played: number | null;
  goals: number | null;
  goals_per_90: number | null;
  raw_data: RawPlayer;
};

type RatedPlayer = BasePlayer & {
  rating: number | null;
};

function buildMetricArray(players: BasePlayer[], positionGroup: string, getter: (m: ReturnType<typeof getCommonMetrics>) => number | null) {
  return players
    .filter((p) => p.position_group === positionGroup)
    .map((p) => getter(getCommonMetrics(p.raw_data)))
    .filter((v): v is number => v !== null);
}

function getPct(value: number | null, values: number[]) {
  if (value === null) return 4;
  return getPandasLikePct10(value, values);
}

function calculateAllRatings(players: BasePlayer[]): RatedPlayer[] {
  const arrays = {
    CF: {
      goals: buildMetricArray(players, "CF", (m) => m.goalsPer90),
      shots: buildMetricArray(players, "CF", (m) => m.shotsPer90),
      goalsMinusXgEff: buildMetricArray(players, "CF", (m) => m.goalsMinusXgEff),
      dribblesPct: buildMetricArray(players, "CF", (m) => m.successfulDribblesPct),
      shotAssists: buildMetricArray(players, "CF", (m) => m.shotAssistsPer90),
      aerialWon: buildMetricArray(players, "CF", (m) => m.aerialDuelsWonPct),
      touchesInBox: buildMetricArray(players, "CF", (m) => m.touchesInBoxPer90),
      recoveries: buildMetricArray(players, "CF", (m) => m.pAdjSlidingTackles),
    },
    CB: {
      progressiveRuns: buildMetricArray(players, "CB", (m) => m.progressiveRunsPer90),
      defDuels: buildMetricArray(players, "CB", (m) => m.defDuelsWonPct),
      interceptions: buildMetricArray(players, "CB", (m) => m.interceptionsPer90),
      accuratePasses: buildMetricArray(players, "CB", (m) => m.accuratePassesPct),
      recoveries: buildMetricArray(players, "CB", (m) => m.pAdjSlidingTackles),
      aerialWon: buildMetricArray(players, "CB", (m) => m.aerialDuelsWonPct),
      passesFinalThird: buildMetricArray(players, "CB", (m) => m.passesToFinalThirdPer90),
      forwardPasses: buildMetricArray(players, "CB", (m) => m.forwardPassesPer90),
    },
    CM: {
      recoveries: buildMetricArray(players, "CM", (m) => m.pAdjSlidingTackles),
      defDuels: buildMetricArray(players, "CM", (m) => m.defDuelsWonPct),
      interceptions: buildMetricArray(players, "CM", (m) => m.interceptionsPer90),
      accuratePasses: buildMetricArray(players, "CM", (m) => m.accuratePassesPct),
      shots: buildMetricArray(players, "CM", (m) => m.shotsPer90),
      forwardPasses: buildMetricArray(players, "CM", (m) => m.forwardPassesPer90),
      passesFinalThird: buildMetricArray(players, "CM", (m) => m.passesToFinalThirdPer90),
      goals: buildMetricArray(players, "CM", (m) => m.goalsPer90),
    },
    FB: {
      progressiveRuns: buildMetricArray(players, "FB", (m) => m.progressiveRunsPer90),
      defDuels: buildMetricArray(players, "FB", (m) => m.defDuelsWonPct),
      crosses: buildMetricArray(players, "FB", (m) => m.crossesPer90),
      accuratePasses: buildMetricArray(players, "FB", (m) => m.accuratePassesPct),
      recoveries: buildMetricArray(players, "FB", (m) => m.pAdjSlidingTackles),
      shotAssists: buildMetricArray(players, "FB", (m) => m.shotAssistsPer90),
      passesFinalThird: buildMetricArray(players, "FB", (m) => m.passesToFinalThirdPer90),
      xA: buildMetricArray(players, "FB", (m) => m.xAPer90),
      dribbles: buildMetricArray(players, "FB", (m) => m.dribblesPer90),
    },
    WG: {
      goals: buildMetricArray(players, "WG", (m) => m.goalsPer90),
      shots: buildMetricArray(players, "WG", (m) => m.shotsPer90),
      dribbles: buildMetricArray(players, "WG", (m) => m.dribblesPer90),
      shotAssists: buildMetricArray(players, "WG", (m) => m.shotAssistsPer90),
      assists: buildMetricArray(players, "WG", (m) => m.assists ?? m.assistsPer90),
      crosses: buildMetricArray(players, "WG", (m) => m.crossesPer90),
      passesPenaltyArea: buildMetricArray(players, "WG", (m) => m.passesToPenaltyAreaPer90),
      touchesInBox: buildMetricArray(players, "WG", (m) => m.touchesInBoxPer90),
    },
    AM: {
      goals: buildMetricArray(players, "AM", (m) => m.goalsPer90),
      shots: buildMetricArray(players, "AM", (m) => m.shotsPer90),
      dribbles: buildMetricArray(players, "AM", (m) => m.dribblesPer90),
      shotAssists: buildMetricArray(players, "AM", (m) => m.shotAssistsPer90),
      assists: buildMetricArray(players, "AM", (m) => m.assists ?? m.assistsPer90),
      crosses: buildMetricArray(players, "AM", (m) => m.crossesPer90),
      passesPenaltyArea: buildMetricArray(players, "AM", (m) => m.passesToPenaltyAreaPer90),
      touchesInBox: buildMetricArray(players, "AM", (m) => m.touchesInBoxPer90),
    },
  };

  return players.map((player) => {
    const m = getCommonMetrics(player.raw_data);
    let rating: number | null = null;

    if (player.position_group === "CF") {
      rating =
        getPct(m.goalsPer90, arrays.CF.goals) * 0.4 +
        getPct(m.shotsPer90, arrays.CF.shots) * 0.2 +
        getPct(m.goalsMinusXgEff, arrays.CF.goalsMinusXgEff) * 0.1 +
        getPct(m.successfulDribblesPct, arrays.CF.dribblesPct) * 0.05 +
        getPct(m.shotAssistsPer90, arrays.CF.shotAssists) * 0.05 +
        getPct(m.aerialDuelsWonPct, arrays.CF.aerialWon) * 0.05 +
        getPct(m.touchesInBoxPer90, arrays.CF.touchesInBox) * 0.1 +
        getPct(m.pAdjSlidingTackles, arrays.CF.recoveries) * 0.05;
    }

    if (player.position_group === "CB") {
      rating =
        getPct(m.progressiveRunsPer90, arrays.CB.progressiveRuns) * 0.1 +
        getPct(m.defDuelsWonPct, arrays.CB.defDuels) * 0.3 +
        getPct(m.interceptionsPer90, arrays.CB.interceptions) * 0.15 +
        getPct(m.accuratePassesPct, arrays.CB.accuratePasses) * 0.15 +
        getPct(m.pAdjSlidingTackles, arrays.CB.recoveries) * 0.1 +
        getPct(m.aerialDuelsWonPct, arrays.CB.aerialWon) * 0.1 +
        getPct(m.passesToFinalThirdPer90, arrays.CB.passesFinalThird) * 0.1 +
        getPct(m.forwardPassesPer90, arrays.CB.forwardPasses) * 0.1;
    }

    if (player.position_group === "CM") {
      rating =
        getPct(m.pAdjSlidingTackles, arrays.CM.recoveries) * 0.1 +
        getPct(m.defDuelsWonPct, arrays.CM.defDuels) * 0.2 +
        getPct(m.interceptionsPer90, arrays.CM.interceptions) * 0.1 +
        getPct(m.accuratePassesPct, arrays.CM.accuratePasses) * 0.15 +
        getPct(m.shotsPer90, arrays.CM.shots) * 0.05 +
        getPct(m.forwardPassesPer90, arrays.CM.forwardPasses) * 0.2 +
        getPct(m.passesToFinalThirdPer90, arrays.CM.passesFinalThird) * 0.15 +
        getPct(m.goalsPer90, arrays.CM.goals) * 0.05;
    }

    if (player.position_group === "FB") {
      rating =
        getPct(m.progressiveRunsPer90, arrays.FB.progressiveRuns) * 0.05 +
        getPct(m.defDuelsWonPct, arrays.FB.defDuels) * 0.25 +
        getPct(m.crossesPer90, arrays.FB.crosses) * 0.15 +
        getPct(m.accuratePassesPct, arrays.FB.accuratePasses) * 0.15 +
        getPct(m.pAdjSlidingTackles, arrays.FB.recoveries) * 0.1 +
        getPct(m.shotAssistsPer90, arrays.FB.shotAssists) * 0.05 +
        getPct(m.passesToFinalThirdPer90, arrays.FB.passesFinalThird) * 0.1 +
        getPct(m.xAPer90, arrays.FB.xA) * 0.05 +
        getPct(m.dribblesPer90, arrays.FB.dribbles) * 0.1;
    }

    if (player.position_group === "WG") {
      rating =
        getPct(m.goalsPer90, arrays.WG.goals) * 0.15 +
        getPct(m.shotsPer90, arrays.WG.shots) * 0.1 +
        getPct(m.dribblesPer90, arrays.WG.dribbles) * 0.25 +
        getPct(m.shotAssistsPer90, arrays.WG.shotAssists) * 0.1 +
        getPct(m.assists ?? m.assistsPer90, arrays.WG.assists) * 0.1 +
        getPct(m.crossesPer90, arrays.WG.crosses) * 0.1 +
        getPct(m.passesToPenaltyAreaPer90, arrays.WG.passesPenaltyArea) * 0.1 +
        getPct(m.touchesInBoxPer90, arrays.WG.touchesInBox) * 0.1;
    }

    if (player.position_group === "AM") {
      rating =
        getPct(m.goalsPer90, arrays.AM.goals) * 0.15 +
        getPct(m.shotsPer90, arrays.AM.shots) * 0.1 +
        getPct(m.dribblesPer90, arrays.AM.dribbles) * 0.25 +
        getPct(m.shotAssistsPer90, arrays.AM.shotAssists) * 0.1 +
        getPct(m.assists ?? m.assistsPer90, arrays.AM.assists) * 0.1 +
        getPct(m.crossesPer90, arrays.AM.crosses) * 0.1 +
        getPct(m.passesToPenaltyAreaPer90, arrays.AM.passesPenaltyArea) * 0.1 +
        getPct(m.touchesInBoxPer90, arrays.AM.touchesInBox) * 0.1;
    }

    return {
      ...player,
      rating: rating === null ? null : Number(rating.toFixed(2)),
    };
  });
}

export async function parseExcelFile(file: File) {
  const buffer = await file.arrayBuffer();
  const workbook = XLSX.read(buffer, { type: "array" });

  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json<RawPlayer>(sheet);

  const basePlayers: BasePlayer[] = rows.map((row) => {
    const playerName = pickString(row, ["Player", "Name", "Jugador"]);
    const team = pickString(row, ["Team", "Equipo"]);
    const positionRaw = pickString(row, ["Position", "Posición"]);
    const age = pickNumber(row, ["Age", "Edad"]);
    const minutesPlayed = pickNumber(row, ["Minutes played", "Minutes", "Minutos"]);
    const positionGroup = mapPosition(positionRaw);

    const goals = pickNumber(row, ["Goals"]);
    const goalsPer90 = pickNumber(row, ["Goals per 90"]);

    return {
      player_name: playerName,
      team,
      position_raw: positionRaw,
      position_group: positionGroup,
      age,
      minutes_played: minutesPlayed,
      goals,
      goals_per_90: goalsPer90,
      raw_data: row,
    };
  });

  return calculateAllRatings(basePlayers);
}