"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { parseExcelFile } from "@/lib/excel";
import { supabase } from "@/lib/supabase";

type ParsedPlayer = {
  player_name: string;
  team: string;
  position_raw: string;
  position_group: string;
  age: number | null;
  minutes_played: number | null;
  goals: number | null;
  goals_per_90: number | null;
  rating: number | null;
  raw_data: Record<string, unknown>;
};

type ThemeMode = "light" | "dark";
type ViewMode = "scouting" | "saved";

type PlayerMetric = {
  label: string;
  value: string;
};

export default function Home() {
  const [players, setPlayers] = useState<ParsedPlayer[]>([]);
  const [message, setMessage] = useState("Sube un Excel para empezar.");
  const [selectedPosition, setSelectedPosition] = useState("ALL");
  const [theme, setTheme] = useState<ThemeMode>("light");
  const [viewMode, setViewMode] = useState<ViewMode>("scouting");
  const [savedPlayers, setSavedPlayers] = useState<ParsedPlayer[]>([]);
  const [selectedPlayer, setSelectedPlayer] = useState<ParsedPlayer | null>(null);

  const [minAgeFilter, setMinAgeFilter] = useState(16);
  const [maxAgeFilter, setMaxAgeFilter] = useState(40);

  const [minMinutesFilter, setMinMinutesFilter] = useState(0);
  const [maxMinutesFilter, setMaxMinutesFilter] = useState(5000);

  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("scouting_theme");
    const savedView = window.localStorage.getItem("scouting_view_mode");

    if (savedTheme === "light" || savedTheme === "dark") {
      setTheme(savedTheme);
    }

    if (savedView === "scouting" || savedView === "saved") {
      setViewMode(savedView);
    }
  }, []);

  useEffect(() => {
    window.localStorage.setItem("scouting_theme", theme);
  }, [theme]);

  useEffect(() => {
    window.localStorage.setItem("scouting_view_mode", viewMode);
  }, [viewMode]);

  useEffect(() => {
    async function loadSavedPlayers() {
      if (!supabase) {
        setMessage("Faltan las variables de Supabase en .env.local");
        return;
      }

      const { data, error } = await supabase
        .from("saved_players")
        .select("*")
        .order("created_at", { ascending: false });

      if (error) {
        console.error(error);
        setMessage("Error cargando jugadores guardados desde Supabase.");
        return;
      }

      const parsed: ParsedPlayer[] = (data || []).map((row: any) => ({
        player_name: row.player_name,
        team: row.team,
        position_raw: row.position_raw,
        position_group: row.position_group,
        age: row.age,
        minutes_played: row.minutes_played,
        goals: row.goals,
        goals_per_90: row.goals_per_90,
        rating: row.rating,
        raw_data: row.raw_data || {},
      }));

      setSavedPlayers(parsed);
    }

    loadSavedPlayers();
  }, []);

  async function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    try {
      const parsedPlayers = await parseExcelFile(file);
      setPlayers(parsedPlayers);
      setMessage(`Excel cargado correctamente. ${parsedPlayers.length} jugadores.`);
      setSelectedPosition("ALL");
      setSelectedPlayer(parsedPlayers[0] ?? null);

      const validAges = parsedPlayers
        .map((p) => p.age)
        .filter((age): age is number => age !== null && Number.isFinite(age));

      if (validAges.length > 0) {
        setMinAgeFilter(Math.min(...validAges));
        setMaxAgeFilter(Math.max(...validAges));
      } else {
        setMinAgeFilter(16);
        setMaxAgeFilter(40);
      }

      const validMinutes = parsedPlayers
        .map((p) => p.minutes_played)
        .filter((m): m is number => m !== null && Number.isFinite(m));

      if (validMinutes.length > 0) {
        setMinMinutesFilter(Math.min(...validMinutes));
        setMaxMinutesFilter(Math.max(...validMinutes));
      } else {
        setMinMinutesFilter(0);
        setMaxMinutesFilter(5000);
      }
    } catch (error) {
      console.error(error);
      setMessage("Error leyendo el Excel.");
    }
  }

  function handleButtonClick() {
    fileInputRef.current?.click();
  }

  function toggleTheme() {
    setTheme((prev) => (prev === "light" ? "dark" : "light"));
  }

  async function savePlayerToFolder(player: ParsedPlayer) {
    const exists = savedPlayers.some(
      (p) => p.player_name === player.player_name && p.team === player.team
    );

    if (exists) {
      setMessage("Ese jugador ya está guardado.");
      return;
    }

    if (!supabase) {
      setMessage("Faltan las variables de Supabase en .env.local");
      return;
    }

    const { error } = await supabase.from("saved_players").insert({
      player_name: player.player_name,
      team: player.team,
      position_raw: player.position_raw,
      position_group: player.position_group,
      age: player.age,
      minutes_played: player.minutes_played,
      goals: player.goals,
      goals_per_90: player.goals_per_90,
      rating: player.rating,
      raw_data: player.raw_data,
    });

    if (error) {
      console.error(error);
      setMessage("Error guardando en Supabase.");
      return;
    }

    setSavedPlayers((prev) => [player, ...prev]);
    setMessage("Jugador guardado en Supabase.");
  }

  async function removePlayerFromFolder(player: ParsedPlayer) {
    if (!supabase) {
      setMessage("Faltan las variables de Supabase en .env.local");
      return;
    }

    const { error } = await supabase
      .from("saved_players")
      .delete()
      .eq("player_name", player.player_name)
      .eq("team", player.team);

    if (error) {
      console.error(error);
      setMessage("Error borrando de Supabase.");
      return;
    }

    setSavedPlayers((prev) =>
      prev.filter(
        (p) => !(p.player_name === player.player_name && p.team === player.team)
      )
    );

    if (
      selectedPlayer &&
      selectedPlayer.player_name === player.player_name &&
      selectedPlayer.team === player.team
    ) {
      setSelectedPlayer(null);
    }

    setMessage("Jugador borrado de Supabase.");
  }

  const positionOptions = useMemo(() => {
    const unique = Array.from(
      new Set(players.map((p) => p.position_group).filter((v) => v && v !== "OTHER"))
    ).sort();

    return ["ALL", ...unique];
  }, [players]);

  const validAges = useMemo(() => {
    return players
      .map((p) => p.age)
      .filter((age): age is number => age !== null && Number.isFinite(age));
  }, [players]);

  const minAvailableAge = validAges.length > 0 ? Math.min(...validAges) : 16;
  const maxAvailableAge = validAges.length > 0 ? Math.max(...validAges) : 40;

  const validMinutes = useMemo(() => {
    return players
      .map((p) => p.minutes_played)
      .filter((m): m is number => m !== null && Number.isFinite(m));
  }, [players]);

  const minAvailableMinutes = validMinutes.length > 0 ? Math.min(...validMinutes) : 0;
  const maxAvailableMinutes =
    validMinutes.length > 0 ? Math.max(...validMinutes) : 5000;

  const filteredPlayers = useMemo(() => {
    const filtered = players.filter((p) => {
      const positionOk =
        selectedPosition === "ALL" ? true : p.position_group === selectedPosition;

      const ageValue = p.age;
      const ageOk =
        ageValue === null ? true : ageValue >= minAgeFilter && ageValue <= maxAgeFilter;

      const minutesValue = p.minutes_played;
      const minutesOk =
        minutesValue === null
          ? true
          : minutesValue >= minMinutesFilter && minutesValue <= maxMinutesFilter;

      return positionOk && ageOk && minutesOk;
    });

    return [...filtered].sort((a, b) => {
      const ratingA = a.rating ?? -1;
      const ratingB = b.rating ?? -1;
      return ratingB - ratingA;
    });
  }, [
    players,
    selectedPosition,
    minAgeFilter,
    maxAgeFilter,
    minMinutesFilter,
    maxMinutesFilter,
  ]);

  const colors = getThemeColors(theme);

  const selectedPlayerProfile = useMemo(() => {
    if (!selectedPlayer) return null;
    return buildPlayerProfile(selectedPlayer);
  }, [selectedPlayer]);

  return (
    <main
      style={{
        minHeight: "100vh",
        background: colors.pageBg,
        color: colors.text,
        fontFamily:
          'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
      }}
    >
      <div
        style={{
          background: colors.topBarBg,
          borderBottom: `1px solid ${colors.topBarBorder}`,
          position: "sticky",
          top: 0,
          zIndex: 20,
        }}
      >
        <div style={topBarInner}>
          <div>
            <div style={{ ...brandName, color: colors.topBarText }}>ScoutBoard</div>
            <div style={{ ...brandSub, color: colors.topBarSubtext }}>
              Al Ain scouting dashboard
            </div>
          </div>

          <div style={topActions}>
            <button
              onClick={() => setViewMode("scouting")}
              style={{
                ...navButton,
                background:
                  viewMode === "scouting"
                    ? colors.navActiveBg
                    : colors.navInactiveBg,
                color:
                  viewMode === "scouting"
                    ? colors.navActiveText
                    : colors.navInactiveText,
                border: `1px solid ${
                  viewMode === "scouting"
                    ? colors.navActiveBorder
                    : colors.navInactiveBorder
                }`,
              }}
            >
              Scouting
            </button>

            <button
              onClick={() => setViewMode("saved")}
              style={{
                ...navButton,
                background:
                  viewMode === "saved"
                    ? colors.navActiveBg
                    : colors.navInactiveBg,
                color:
                  viewMode === "saved"
                    ? colors.navActiveText
                    : colors.navInactiveText,
                border: `1px solid ${
                  viewMode === "saved"
                    ? colors.navActiveBorder
                    : colors.navInactiveBorder
                }`,
              }}
            >
              Carpeta
            </button>

            <button
              onClick={toggleTheme}
              style={{
                ...topButton,
                background: colors.secondaryButtonBg,
                color: colors.secondaryButtonText,
                border: `1px solid ${colors.secondaryButtonBorder}`,
              }}
            >
              {theme === "light" ? "Noche" : "Día"}
            </button>

            <button
              onClick={handleButtonClick}
              style={{
                ...topButton,
                background: colors.primaryButtonBg,
                color: colors.primaryButtonText,
                border: "none",
              }}
            >
              Subir Excel
            </button>

            <input
              type="file"
              accept=".xlsx,.xls"
              ref={fileInputRef}
              onChange={handleFileChange}
              style={{ display: "none" }}
            />
          </div>
        </div>
      </div>

      <div style={pageWrap}>
        <div
          style={{
            ...heroCard,
            background: colors.heroBg,
            color: colors.heroText,
            border: `1px solid ${colors.heroBorder}`,
            boxShadow: colors.heroShadow,
          }}
        >
          <div style={heroLeft}>
            <div style={{ ...heroEyebrow, color: colors.heroMuted }}>
              PLAYER ANALYTICS
            </div>
            <h1 style={{ ...heroTitle, color: colors.heroText }}>
              {viewMode === "scouting" ? "Scouting board" : "Saved folder"}
            </h1>
            <p style={{ ...heroText, color: colors.heroMuted }}>
              {viewMode === "scouting"
                ? "Filtra jugadores por posición, edad y minutos, y abre una ficha más amplia al seleccionarlos."
                : "Tu carpeta privada con jugadores guardados en Supabase."}
            </p>
          </div>

          <div style={heroStatsGrid}>
            <div
              style={{
                ...heroStatCard,
                background: colors.statCardBg,
                border: `1px solid ${colors.statCardBorder}`,
              }}
            >
              <div style={{ ...heroStatLabel, color: colors.heroMuted }}>Players</div>
              <div style={{ ...heroStatValue, color: colors.heroText }}>{players.length}</div>
            </div>

            <div
              style={{
                ...heroStatCard,
                background: colors.statCardBg,
                border: `1px solid ${colors.statCardBorder}`,
              }}
            >
              <div style={{ ...heroStatLabel, color: colors.heroMuted }}>Visible</div>
              <div style={{ ...heroStatValue, color: colors.heroText }}>
                {filteredPlayers.length}
              </div>
            </div>

            <div
              style={{
                ...heroStatCard,
                background: colors.statCardBg,
                border: `1px solid ${colors.statCardBorder}`,
              }}
            >
              <div style={{ ...heroStatLabel, color: colors.heroMuted }}>Saved</div>
              <div style={{ ...heroStatValue, color: colors.heroText }}>
                {savedPlayers.length}
              </div>
            </div>
          </div>
        </div>

        {viewMode === "scouting" ? (
          <>
            {selectedPlayer && selectedPlayerProfile ? (
              <div
                style={{
                  ...card,
                  background: colors.cardBg,
                  border: `1px solid ${colors.cardBorder}`,
                  boxShadow: colors.cardShadow,
                  marginTop: "18px",
                  overflow: "hidden",
                }}
              >
                <div
                  style={{
                    ...selectedHero,
                    background: colors.selectedHeaderBg,
                    border: `1px solid ${colors.selectedHeaderBorder}`,
                  }}
                >
                  <div style={{ flex: "1 1 420px" }}>
                    <div
                      style={{
                        fontSize: "12px",
                        fontWeight: 800,
                        letterSpacing: "0.08em",
                        textTransform: "uppercase",
                        color: colors.selectedHeaderMuted,
                        marginBottom: "10px",
                      }}
                    >
                      Player profile
                    </div>

                    <div
                      style={{
                        fontSize: "clamp(28px, 4vw, 38px)",
                        fontWeight: 800,
                        lineHeight: 1.02,
                        color: colors.text,
                      }}
                    >
                      {selectedPlayer.player_name || "-"}
                    </div>

                    <div
                      style={{
                        marginTop: "10px",
                        fontSize: "15px",
                        color: colors.muted,
                        display: "flex",
                        gap: "10px",
                        flexWrap: "wrap",
                      }}
                    >
                      <span>{selectedPlayer.team || "-"}</span>
                      <span>•</span>
                      <span>{selectedPlayer.position_raw || "-"}</span>
                      <span>•</span>
                      <span>{selectedPlayerProfile.nationality}</span>
                    </div>
                  </div>

                  <div
                    style={{
                      display: "flex",
                      gap: "10px",
                      alignItems: "center",
                      flexWrap: "wrap",
                    }}
                  >
                    {selectedPlayer.rating !== null ? (
                      <span
                        style={{
                          ...getRatingBadgeStyle(selectedPlayer.rating, theme),
                          fontSize: "16px",
                          minWidth: "82px",
                          padding: "10px 14px",
                        }}
                      >
                        {selectedPlayer.rating.toFixed(2)}
                      </span>
                    ) : (
                      <span
                        style={{
                          ...mutedBadge,
                          color: colors.muted,
                          border: `1px solid ${colors.softBorder}`,
                          minWidth: "82px",
                          padding: "10px 14px",
                          fontSize: "16px",
                        }}
                      >
                        -
                      </span>
                    )}

                    <button
                      onClick={() => savePlayerToFolder(selectedPlayer)}
                      style={{
                        ...topButton,
                        background: colors.primaryButtonBg,
                        color: colors.primaryButtonText,
                        border: "none",
                      }}
                    >
                      Guardar jugador
                    </button>
                  </div>
                </div>

                <div style={{ marginTop: "18px", display: "grid", gap: "18px" }}>
                  <div style={profileMainGrid}>
                    <div
                      style={{
                        ...profileSectionCard,
                        background: colors.softBg,
                        border: `1px solid ${colors.softBorder}`,
                      }}
                    >
                      <div style={{ ...sectionTitle, color: colors.text }}>
                        Información general
                      </div>

                      <div style={profileInfoGrid}>
                        <InfoBox label="Team" value={selectedPlayer.team || "-"} colors={colors} />
                        <InfoBox
                          label="Position"
                          value={selectedPlayer.position_raw || "-"}
                          colors={colors}
                        />
                        <InfoBox label="Age" value={selectedPlayer.age ?? "-"} colors={colors} />
                        <InfoBox
                          label="Minutes"
                          value={selectedPlayer.minutes_played ?? "-"}
                          colors={colors}
                        />
                        <InfoBox
                          label="Goals"
                          value={selectedPlayer.goals ?? "-"}
                          colors={colors}
                        />
                        <InfoBox
                          label="Goals/90"
                          value={
                            selectedPlayer.goals_per_90 !== null
                              ? selectedPlayer.goals_per_90.toFixed(2)
                              : "-"
                          }
                          colors={colors}
                        />
                        <InfoBox
                          label="Height"
                          value={selectedPlayerProfile.height}
                          colors={colors}
                        />
                        <InfoBox
                          label="Contract end"
                          value={selectedPlayerProfile.contractEnd}
                          colors={colors}
                        />
                        <InfoBox label="Foot" value={selectedPlayerProfile.foot} colors={colors} />
                        <InfoBox
                          label="Country"
                          value={selectedPlayerProfile.nationality}
                          colors={colors}
                        />
                      </div>
                    </div>

                    <div
                      style={{
                        ...profileSectionCard,
                        background: colors.softBg,
                        border: `1px solid ${colors.softBorder}`,
                      }}
                    >
                      <div style={{ ...sectionTitle, color: colors.text }}>Key metrics</div>

                      {selectedPlayerProfile.keyMetrics.length === 0 ? (
                        <div style={{ color: colors.muted, fontSize: "14px" }}>
                          No se han encontrado métricas extra claras en este Excel.
                        </div>
                      ) : (
                        <div style={metricsGrid}>
                          {selectedPlayerProfile.keyMetrics.map((metric) => (
                            <MetricCard
                              key={metric.label}
                              label={metric.label}
                              value={metric.value}
                              colors={colors}
                            />
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  <div
                    style={{
                      ...profileSectionCard,
                      background: colors.softBg,
                      border: `1px solid ${colors.softBorder}`,
                    }}
                  >
                    <div style={{ ...sectionTitle, color: colors.text }}>Resumen rápido</div>

                    <div style={summaryGrid}>
                      <SummaryPill
                        title="Profile"
                        value={`${selectedPlayer.position_raw || "-"} | ${
                          selectedPlayer.age ?? "-"
                        } years`}
                        colors={colors}
                      />
                      <SummaryPill
                        title="Output"
                        value={`${selectedPlayer.goals ?? "-"} goals | ${
                          selectedPlayer.goals_per_90 !== null
                            ? selectedPlayer.goals_per_90.toFixed(2)
                            : "-"
                        } per 90`}
                        colors={colors}
                      />
                      <SummaryPill
                        title="Availability"
                        value={`${selectedPlayer.minutes_played ?? "-"} minutes`}
                        colors={colors}
                      />
                      <SummaryPill
                        title="Scouting"
                        value={`Rating ${
                          selectedPlayer.rating !== null
                            ? selectedPlayer.rating.toFixed(2)
                            : "-"
                        }`}
                        colors={colors}
                      />
                    </div>
                  </div>
                </div>
              </div>
            ) : null}

            <div
              style={{
                ...card,
                background: colors.cardBg,
                border: `1px solid ${colors.cardBorder}`,
                boxShadow: colors.cardShadow,
                marginTop: "18px",
              }}
            >
              <div style={cardTop}>
                <div>
                  <div style={{ ...cardTitle, color: colors.text }}>Filtros</div>
                  <div style={{ ...cardSubtitle, color: colors.muted }}>{message}</div>
                </div>
              </div>

              <div style={filtersGrid}>
                <div style={filterBlock}>
                  <label style={{ ...filterLabel, color: colors.label }}>Position</label>
                  <select
                    value={selectedPosition}
                    onChange={(e) => setSelectedPosition(e.target.value)}
                    style={{
                      ...selectStyle,
                      background: colors.inputBg,
                      color: colors.text,
                      border: `1px solid ${colors.inputBorder}`,
                    }}
                  >
                    {positionOptions.map((option) => (
                      <option key={option} value={option}>
                        {option === "ALL" ? "All positions" : option}
                      </option>
                    ))}
                  </select>
                </div>

                <div style={filterBlock}>
                  <label style={{ ...filterLabel, color: colors.label }}>Edad</label>
                  <div
                    style={{
                      ...rangeCard,
                      background: colors.inputBg,
                      border: `1px solid ${colors.inputBorder}`,
                    }}
                  >
                    <div style={{ ...rangeValues, color: colors.text }}>
                      <span>{minAgeFilter}</span>
                      <span>{maxAgeFilter}</span>
                    </div>

                    <input
                      type="range"
                      min={minAvailableAge}
                      max={maxAvailableAge}
                      value={minAgeFilter}
                      onChange={(e) => {
                        const value = Number(e.target.value);
                        setMinAgeFilter(Math.min(value, maxAgeFilter));
                      }}
                      style={rangeStyle}
                    />

                    <input
                      type="range"
                      min={minAvailableAge}
                      max={maxAvailableAge}
                      value={maxAgeFilter}
                      onChange={(e) => {
                        const value = Number(e.target.value);
                        setMaxAgeFilter(Math.max(value, minAgeFilter));
                      }}
                      style={{ ...rangeStyle, marginTop: "8px" }}
                    />
                  </div>
                </div>

                <div style={filterBlock}>
                  <label style={{ ...filterLabel, color: colors.label }}>Minutes</label>
                  <div
                    style={{
                      ...rangeCard,
                      background: colors.inputBg,
                      border: `1px solid ${colors.inputBorder}`,
                    }}
                  >
                    <div style={{ ...rangeValues, color: colors.text }}>
                      <span>{minMinutesFilter}</span>
                      <span>{maxMinutesFilter}</span>
                    </div>

                    <input
                      type="range"
                      min={minAvailableMinutes}
                      max={maxAvailableMinutes}
                      value={minMinutesFilter}
                      onChange={(e) => {
                        const value = Number(e.target.value);
                        setMinMinutesFilter(Math.min(value, maxMinutesFilter));
                      }}
                      style={rangeStyle}
                    />

                    <input
                      type="range"
                      min={minAvailableMinutes}
                      max={maxAvailableMinutes}
                      value={maxMinutesFilter}
                      onChange={(e) => {
                        const value = Number(e.target.value);
                        setMaxMinutesFilter(Math.max(value, minMinutesFilter));
                      }}
                      style={{ ...rangeStyle, marginTop: "8px" }}
                    />
                  </div>
                </div>
              </div>
            </div>

            <div
              style={{
                ...card,
                background: colors.cardBg,
                border: `1px solid ${colors.cardBorder}`,
                boxShadow: colors.cardShadow,
                marginTop: "18px",
                overflow: "hidden",
              }}
            >
              <div style={cardTop}>
                <div>
                  <div style={{ ...cardTitle, color: colors.text }}>Players table</div>
                  <div style={{ ...cardSubtitle, color: colors.muted }}>
                    Haz click en un jugador para abrir su ficha completa
                  </div>
                </div>
              </div>

              <div style={tableContainer}>
                <table style={tableStyle}>
                  <thead>
                    <tr style={{ background: colors.tableHeadBg }}>
                      <th style={{ ...th, color: colors.tableHeadText }}>#</th>
                      <th style={{ ...th, color: colors.tableHeadText }}>Player</th>
                      <th style={{ ...th, color: colors.tableHeadText }}>Team</th>
                      <th style={{ ...th, color: colors.tableHeadText }}>Position</th>
                      <th style={{ ...th, color: colors.tableHeadText }}>Age</th>
                      <th style={{ ...th, color: colors.tableHeadText }}>Minutes</th>
                      <th style={{ ...th, color: colors.tableHeadText }}>Goals</th>
                      <th style={{ ...th, color: colors.tableHeadText }}>Goals/90</th>
                      <th style={{ ...th, color: colors.tableHeadText }}>Rating</th>
                      <th style={{ ...th, color: colors.tableHeadText }}>Guardar</th>
                    </tr>
                  </thead>

                  <tbody>
                    {filteredPlayers.length === 0 ? (
                      <tr>
                        <td
                          style={{
                            ...tdEmpty,
                            color: colors.muted,
                            borderTop: `1px solid ${colors.rowBorder}`,
                          }}
                          colSpan={10}
                        >
                          No hay datos para esos filtros.
                        </td>
                      </tr>
                    ) : (
                      filteredPlayers.map((p, i) => {
                        const alreadySaved = savedPlayers.some(
                          (sp) => sp.player_name === p.player_name && sp.team === p.team
                        );

                        const isSelected =
                          selectedPlayer?.player_name === p.player_name &&
                          selectedPlayer?.team === p.team;

                        return (
                          <tr
                            key={`${p.player_name}-${i}`}
                            onClick={() => setSelectedPlayer(p)}
                            style={{
                              borderTop: `1px solid ${colors.rowBorder}`,
                              background: isSelected ? colors.selectedRowBg : "transparent",
                              cursor: "pointer",
                            }}
                          >
                            <td style={{ ...td, color: colors.muted }}>{i + 1}</td>
                            <td style={{ ...tdStrong, color: colors.text }}>
                              {p.player_name || "-"}
                            </td>
                            <td style={{ ...td, color: colors.text }}>{p.team || "-"}</td>
                            <td style={{ ...td, color: colors.text }}>
                              {p.position_raw || "-"}
                            </td>
                            <td style={{ ...td, color: colors.text }}>{p.age ?? "-"}</td>
                            <td style={{ ...td, color: colors.text }}>
                              {p.minutes_played ?? "-"}
                            </td>
                            <td style={{ ...td, color: colors.text }}>{p.goals ?? "-"}</td>
                            <td style={{ ...td, color: colors.text }}>
                              {p.goals_per_90 !== null ? p.goals_per_90.toFixed(2) : "-"}
                            </td>
                            <td style={td}>
                              {p.rating === null ? (
                                "-"
                              ) : (
                                <span style={getRatingBadgeStyle(p.rating, theme)}>
                                  {p.rating.toFixed(2)}
                                </span>
                              )}
                            </td>
                            <td style={td}>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  savePlayerToFolder(p);
                                }}
                                disabled={alreadySaved}
                                style={{
                                  ...smallButton,
                                  background: alreadySaved
                                    ? colors.disabledButtonBg
                                    : colors.primaryButtonBg,
                                  color: alreadySaved
                                    ? colors.disabledButtonText
                                    : colors.primaryButtonText,
                                  border: `1px solid ${
                                    alreadySaved
                                      ? colors.disabledButtonBorder
                                      : "transparent"
                                  }`,
                                  cursor: alreadySaved ? "default" : "pointer",
                                }}
                              >
                                {alreadySaved ? "Guardado" : "Guardar"}
                              </button>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </>
        ) : (
          <div
            style={{
              ...card,
              background: colors.cardBg,
              border: `1px solid ${colors.cardBorder}`,
              boxShadow: colors.cardShadow,
              marginTop: "18px",
            }}
          >
            <div style={cardTop}>
              <div>
                <div style={{ ...cardTitle, color: colors.text }}>Carpeta de jugadores</div>
                <div style={{ ...cardSubtitle, color: colors.muted }}>
                  Tus jugadores guardados, con su información principal
                </div>
              </div>
            </div>

            {savedPlayers.length === 0 ? (
              <div
                style={{
                  color: colors.muted,
                  fontSize: "14px",
                  padding: "4px 2px 10px 2px",
                }}
              >
                No hay jugadores guardados todavía.
              </div>
            ) : (
              <div style={savedGrid}>
                {savedPlayers.map((player, index) => {
                  const profile = buildPlayerProfile(player);

                  return (
                    <div
                      key={`${player.player_name}-${player.team}-${index}`}
                      style={{
                        ...savedCard,
                        background: colors.softBg,
                        border: `1px solid ${colors.softBorder}`,
                      }}
                    >
                      <div style={savedCardTop}>
                        <div>
                          <div style={{ ...savedName, color: colors.text }}>
                            {player.player_name}
                          </div>
                          <div style={{ ...savedMeta, color: colors.muted }}>{player.team}</div>
                        </div>

                        <div>
                          {player.rating !== null ? (
                            <span style={getRatingBadgeStyle(player.rating, theme)}>
                              {player.rating.toFixed(2)}
                            </span>
                          ) : (
                            <span
                              style={{
                                ...mutedBadge,
                                color: colors.muted,
                                border: `1px solid ${colors.softBorder}`,
                              }}
                            >
                              -
                            </span>
                          )}
                        </div>
                      </div>

                      <div style={infoGrid}>
                        <InfoBox
                          label="Position"
                          value={player.position_raw || "-"}
                          colors={colors}
                        />
                        <InfoBox label="Age" value={player.age ?? "-"} colors={colors} />
                        <InfoBox
                          label="Minutes"
                          value={player.minutes_played ?? "-"}
                          colors={colors}
                        />
                        <InfoBox label="Height" value={profile.height} colors={colors} />
                        <InfoBox label="Contract" value={profile.contractEnd} colors={colors} />
                        <InfoBox label="Foot" value={profile.foot} colors={colors} />
                      </div>

                      <div
                        style={{
                          marginTop: "14px",
                          display: "flex",
                          gap: "10px",
                          flexWrap: "wrap",
                        }}
                      >
                        <button
                          onClick={() => {
                            setSelectedPlayer(player);
                            setViewMode("scouting");
                          }}
                          style={{
                            ...smallButton,
                            background: colors.primaryButtonBg,
                            color: colors.primaryButtonText,
                            border: "none",
                          }}
                        >
                          Ver ficha
                        </button>

                        <button
                          onClick={() => removePlayerFromFolder(player)}
                          style={{
                            ...smallButton,
                            background: colors.deleteButtonBg,
                            color: colors.deleteButtonText,
                            border: `1px solid ${colors.deleteButtonBorder}`,
                          }}
                        >
                          Borrar de carpeta
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>
    </main>
  );
}

function InfoBox({
  label,
  value,
  colors,
}: {
  label: string;
  value: string | number;
  colors: ReturnType<typeof getThemeColors>;
}) {
  return (
    <div
      style={{
        background: colors.infoBoxBg,
        border: `1px solid ${colors.infoBoxBorder}`,
        borderRadius: "14px",
        padding: "12px",
      }}
    >
      <div
        style={{
          fontSize: "11px",
          fontWeight: 700,
          textTransform: "uppercase",
          letterSpacing: "0.05em",
          color: colors.label,
          marginBottom: "6px",
        }}
      >
        {label}
      </div>
      <div style={{ fontSize: "15px", fontWeight: 700, color: colors.text }}>
        {value}
      </div>
    </div>
  );
}

function MetricCard({
  label,
  value,
  colors,
}: {
  label: string;
  value: string;
  colors: ReturnType<typeof getThemeColors>;
}) {
  return (
    <div
      style={{
        background: colors.infoBoxBg,
        border: `1px solid ${colors.infoBoxBorder}`,
        borderRadius: "16px",
        padding: "14px",
      }}
    >
      <div
        style={{
          fontSize: "12px",
          color: colors.label,
          fontWeight: 700,
          marginBottom: "8px",
        }}
      >
        {label}
      </div>
      <div
        style={{
          fontSize: "22px",
          fontWeight: 800,
          color: colors.text,
          letterSpacing: "-0.02em",
        }}
      >
        {value}
      </div>
    </div>
  );
}

function SummaryPill({
  title,
  value,
  colors,
}: {
  title: string;
  value: string;
  colors: ReturnType<typeof getThemeColors>;
}) {
  return (
    <div
      style={{
        background: colors.infoBoxBg,
        border: `1px solid ${colors.infoBoxBorder}`,
        borderRadius: "999px",
        padding: "12px 14px",
      }}
    >
      <div
        style={{
          fontSize: "11px",
          fontWeight: 800,
          color: colors.label,
          textTransform: "uppercase",
          marginBottom: "4px",
        }}
      >
        {title}
      </div>
      <div style={{ fontSize: "14px", fontWeight: 700, color: colors.text }}>
        {value}
      </div>
    </div>
  );
}

function buildPlayerProfile(player: ParsedPlayer) {
  const raw = player.raw_data || {};

  const height = findValueByKeys(raw, [
    "Height",
    "height",
    "Player height",
    "Player Height",
    "Altura",
    "altura",
  ]);

  const contractEnd = findValueByKeys(raw, [
    "Contract expires",
    "Contract end",
    "Contract until",
    "End of contract",
    "Fin contrato",
    "Contract expiration",
    "contract_expires",
    "contract_end",
  ]);

  const foot = findValueByKeys(raw, [
    "Foot",
    "foot",
    "Preferred foot",
    "Strong foot",
    "Pie",
    "Pierna",
  ]);

  const nationality = findValueByKeys(raw, [
    "Nationality",
    "nationality",
    "Country",
    "country",
    "Passport country",
    "Nation",
    "País",
    "Pais",
  ]);

  const candidateMetrics = [
    ["xG/90", ["xG per 90", "xG/90", "xG p90", "xG"]],
    ["xA/90", ["xA per 90", "xA/90", "xA p90", "xA"]],
    ["Shots/90", ["Shots per 90", "Shots/90", "Shots"]],
    [
      "Touches box/90",
      ["Touches in box per 90", "Touches in box/90", "Touches in penalty area per 90"],
    ],
    ["Progressive runs/90", ["Progressive runs per 90", "Progressive runs/90"]],
    ["Dribbles/90", ["Dribbles per 90", "Dribbles/90"]],
    ["Crosses/90", ["Crosses per 90", "Crosses/90"]],
    ["Passes final third/90", ["Passes to final third per 90", "Passes final third/90"]],
    [
      "Passes area/90",
      ["Passes to penalty area per 90", "Passes to penalty area/90", "Passes to box/90"],
    ],
    ["Interceptions/90", ["Interceptions per 90", "Interceptions/90"]],
    ["Def. duels won %", ["Defensive duels won, %", "Defensive duels won %"]],
    ["Aerial duels won %", ["Aerial duels won, %", "Aerial duels won %"]],
  ] as const;

  const keyMetrics: PlayerMetric[] = [];

  for (const [label, keys] of candidateMetrics) {
    const found = findValueByKeys(raw, [...keys]);
    if (found !== "-") {
      keyMetrics.push({
        label,
        value: found,
      });
    }
  }

  return {
    height,
    contractEnd,
    foot,
    nationality,
    keyMetrics: keyMetrics.slice(0, 6),
  };
}

function findValueByKeys(raw: Record<string, unknown>, keys: string[]) {
  for (const key of keys) {
    const exact = raw[key];
    if (hasMeaningfulValue(exact)) return formatUnknownValue(exact);
  }

  const entries = Object.entries(raw);

  for (const [entryKey, value] of entries) {
    const normalizedEntry = normalizeKey(entryKey);

    for (const key of keys) {
      if (normalizedEntry === normalizeKey(key)) {
        if (hasMeaningfulValue(value)) return formatUnknownValue(value);
      }
    }
  }

  return "-";
}

function normalizeKey(value: string) {
  return value.toLowerCase().replace(/[^a-z0-9]/g, "");
}

function hasMeaningfulValue(value: unknown) {
  if (value === null || value === undefined) return false;
  if (typeof value === "string" && value.trim() === "") return false;
  return true;
}

function formatUnknownValue(value: unknown) {
  if (typeof value === "number") {
    return Number.isInteger(value) ? String(value) : value.toFixed(2);
  }

  if (typeof value === "string") {
    return value;
  }

  return String(value);
}

function getThemeColors(theme: ThemeMode) {
  if (theme === "dark") {
    return {
      pageBg: "#08111f",
      text: "#e5eefb",
      muted: "#8ea3bf",
      label: "#9eb1ca",
      topBarBg: "#050b15",
      topBarBorder: "rgba(255,255,255,0.08)",
      topBarText: "#ffffff",
      topBarSubtext: "rgba(255,255,255,0.66)",
      primaryButtonBg: "#7c3aed",
      primaryButtonText: "#ffffff",
      secondaryButtonBg: "#0f1a2a",
      secondaryButtonText: "#dbe7f7",
      secondaryButtonBorder: "#22324a",
      navActiveBg: "#ffffff",
      navActiveText: "#0f172a",
      navActiveBorder: "#ffffff",
      navInactiveBg: "#0f1a2a",
      navInactiveText: "#dbe7f7",
      navInactiveBorder: "#22324a",
      heroBg: "linear-gradient(135deg, #0b1220 0%, #162235 100%)",
      heroText: "#ffffff",
      heroMuted: "rgba(255,255,255,0.72)",
      heroBorder: "rgba(255,255,255,0.06)",
      heroShadow: "0 18px 40px rgba(0,0,0,0.28)",
      statCardBg: "rgba(255,255,255,0.05)",
      statCardBorder: "rgba(255,255,255,0.08)",
      cardBg: "#0f1a2a",
      cardBorder: "#1e2e45",
      cardShadow: "0 10px 24px rgba(0,0,0,0.22)",
      inputBg: "#0b1422",
      inputBorder: "#24354f",
      softBg: "#0b1422",
      softBorder: "#20314a",
      infoBoxBg: "#0b1422",
      infoBoxBorder: "#20314a",
      tableHeadBg: "#0b1422",
      tableHeadText: "#8ea3bf",
      rowBorder: "#1e2e45",
      deleteButtonBg: "rgba(239,68,68,0.12)",
      deleteButtonText: "#fca5a5",
      deleteButtonBorder: "rgba(239,68,68,0.25)",
      disabledButtonBg: "#111c2d",
      disabledButtonText: "#6f839e",
      disabledButtonBorder: "#24354f",
      selectedHeaderBg:
        "linear-gradient(135deg, rgba(124,58,237,0.10) 0%, rgba(255,255,255,0.02) 100%)",
      selectedHeaderBorder: "rgba(124,58,237,0.20)",
      selectedHeaderMuted: "#b9a7f9",
      selectedRowBg: "rgba(124,58,237,0.10)",
    };
  }

  return {
    pageBg: "#f4f7fb",
    text: "#0f172a",
    muted: "#64748b",
    label: "#64748b",
    topBarBg: "#ffffff",
    topBarBorder: "#e8edf4",
    topBarText: "#0f172a",
    topBarSubtext: "#64748b",
    primaryButtonBg: "#0f172a",
    primaryButtonText: "#ffffff",
    secondaryButtonBg: "#ffffff",
    secondaryButtonText: "#0f172a",
    secondaryButtonBorder: "#dbe2ea",
    navActiveBg: "#0f172a",
    navActiveText: "#ffffff",
    navActiveBorder: "#0f172a",
    navInactiveBg: "#ffffff",
    navInactiveText: "#475569",
    navInactiveBorder: "#dbe2ea",
    heroBg: "linear-gradient(135deg, #0f172a 0%, #1e293b 100%)",
    heroText: "#ffffff",
    heroMuted: "rgba(255,255,255,0.78)",
    heroBorder: "rgba(255,255,255,0.06)",
    heroShadow: "0 18px 40px rgba(15,23,42,0.12)",
    statCardBg: "rgba(255,255,255,0.08)",
    statCardBorder: "rgba(255,255,255,0.10)",
    cardBg: "#ffffff",
    cardBorder: "#e2e8f0",
    cardShadow: "0 10px 24px rgba(15,23,42,0.04)",
    inputBg: "#f8fafc",
    inputBorder: "#dbe2ea",
    softBg: "#f8fafc",
    softBorder: "#e2e8f0",
    infoBoxBg: "#ffffff",
    infoBoxBorder: "#e8edf4",
    tableHeadBg: "#f8fafc",
    tableHeadText: "#64748b",
    rowBorder: "#eef2f7",
    deleteButtonBg: "rgba(239,68,68,0.08)",
    deleteButtonText: "#b91c1c",
    deleteButtonBorder: "rgba(239,68,68,0.18)",
    disabledButtonBg: "#eef2f7",
    disabledButtonText: "#94a3b8",
    disabledButtonBorder: "#e2e8f0",
    selectedHeaderBg:
      "linear-gradient(135deg, rgba(15,23,42,0.03) 0%, rgba(15,23,42,0.01) 100%)",
    selectedHeaderBorder: "#e2e8f0",
    selectedHeaderMuted: "#7c3aed",
    selectedRowBg: "rgba(15,23,42,0.04)",
  };
}

function getRatingBadgeStyle(rating: number, theme: ThemeMode): React.CSSProperties {
  const dark = theme === "dark";

  let background = dark ? "rgba(239, 68, 68, 0.16)" : "rgba(239, 68, 68, 0.10)";
  let color = dark ? "#fca5a5" : "#b91c1c";
  let border = dark
    ? "1px solid rgba(239, 68, 68, 0.25)"
    : "1px solid rgba(239, 68, 68, 0.18)";

  if (rating >= 7.5) {
    background = dark ? "rgba(34, 197, 94, 0.18)" : "rgba(34, 197, 94, 0.12)";
    color = dark ? "#86efac" : "#166534";
    border = dark
      ? "1px solid rgba(34, 197, 94, 0.30)"
      : "1px solid rgba(34, 197, 94, 0.20)";
  } else if (rating >= 6) {
    background = dark ? "rgba(245, 158, 11, 0.18)" : "rgba(245, 158, 11, 0.12)";
    color = dark ? "#fde68a" : "#92400e";
    border = dark
      ? "1px solid rgba(245, 158, 11, 0.30)"
      : "1px solid rgba(245, 158, 11, 0.20)";
  }

  return {
    display: "inline-flex",
    alignItems: "center",
    justifyContent: "center",
    minWidth: "66px",
    padding: "6px 10px",
    borderRadius: "999px",
    background,
    color,
    border,
    fontWeight: 700,
    fontSize: "13px",
  };
}

const topBarInner: React.CSSProperties = {
  maxWidth: "1400px",
  margin: "0 auto",
  padding: "14px 20px",
  display: "flex",
  alignItems: "center",
  justifyContent: "space-between",
  gap: "14px",
  flexWrap: "wrap",
};

const brandName: React.CSSProperties = {
  fontSize: "20px",
  fontWeight: 800,
  letterSpacing: "-0.02em",
};

const brandSub: React.CSSProperties = {
  fontSize: "12px",
  marginTop: "4px",
};

const topActions: React.CSSProperties = {
  display: "flex",
  alignItems: "center",
  gap: "10px",
  flexWrap: "wrap",
};

const navButton: React.CSSProperties = {
  borderRadius: "12px",
  padding: "10px 14px",
  fontSize: "13px",
  fontWeight: 700,
  cursor: "pointer",
};

const topButton: React.CSSProperties = {
  borderRadius: "12px",
  padding: "10px 14px",
  fontSize: "13px",
  fontWeight: 700,
  cursor: "pointer",
};

const pageWrap: React.CSSProperties = {
  maxWidth: "1400px",
  margin: "0 auto",
  padding: "20px",
};

const heroCard: React.CSSProperties = {
  borderRadius: "24px",
  padding: "24px",
  display: "flex",
  justifyContent: "space-between",
  gap: "20px",
  flexWrap: "wrap",
};

const heroLeft: React.CSSProperties = {
  flex: "1 1 420px",
};

const heroEyebrow: React.CSSProperties = {
  fontSize: "12px",
  fontWeight: 800,
  letterSpacing: "0.08em",
  marginBottom: "10px",
};

const heroTitle: React.CSSProperties = {
  fontSize: "clamp(28px, 4vw, 38px)",
  lineHeight: 1.02,
  fontWeight: 800,
  margin: 0,
};

const heroText: React.CSSProperties = {
  marginTop: "10px",
  fontSize: "15px",
  maxWidth: "680px",
};

const heroStatsGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
  gap: "12px",
  flex: "1 1 320px",
};

const heroStatCard: React.CSSProperties = {
  borderRadius: "18px",
  padding: "18px",
};

const heroStatLabel: React.CSSProperties = {
  fontSize: "12px",
  marginBottom: "8px",
};

const heroStatValue: React.CSSProperties = {
  fontSize: "28px",
  fontWeight: 800,
};

const card: React.CSSProperties = {
  borderRadius: "22px",
  padding: "18px",
};

const cardTop: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  gap: "16px",
  alignItems: "center",
  marginBottom: "16px",
  flexWrap: "wrap",
};

const cardTitle: React.CSSProperties = {
  fontSize: "20px",
  fontWeight: 800,
};

const cardSubtitle: React.CSSProperties = {
  fontSize: "13px",
  marginTop: "4px",
};

const filtersGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
  gap: "16px",
};

const filterBlock: React.CSSProperties = {
  display: "flex",
  flexDirection: "column",
  gap: "8px",
};

const filterLabel: React.CSSProperties = {
  fontSize: "12px",
  fontWeight: 700,
  textTransform: "uppercase",
  letterSpacing: "0.05em",
};

const selectStyle: React.CSSProperties = {
  height: "46px",
  borderRadius: "14px",
  padding: "0 14px",
  fontSize: "14px",
  outline: "none",
};

const rangeCard: React.CSSProperties = {
  borderRadius: "14px",
  padding: "14px",
};

const rangeValues: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  marginBottom: "10px",
  fontSize: "14px",
  fontWeight: 700,
};

const rangeStyle: React.CSSProperties = {
  width: "100%",
};

const tableContainer: React.CSSProperties = {
  overflowX: "auto",
  marginTop: "-2px",
};

const tableStyle: React.CSSProperties = {
  width: "100%",
  borderCollapse: "collapse",
};

const th: React.CSSProperties = {
  padding: "14px 16px",
  textAlign: "left",
  fontSize: "12px",
  fontWeight: 800,
  textTransform: "uppercase",
  letterSpacing: "0.04em",
  whiteSpace: "nowrap",
};

const td: React.CSSProperties = {
  padding: "14px 16px",
  fontSize: "14px",
  whiteSpace: "nowrap",
};

const tdStrong: React.CSSProperties = {
  ...td,
  fontWeight: 700,
};

const tdEmpty: React.CSSProperties = {
  padding: "30px 16px",
  textAlign: "center",
  fontSize: "14px",
};

const savedGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(280px, 1fr))",
  gap: "16px",
};

const savedCard: React.CSSProperties = {
  borderRadius: "20px",
  padding: "18px",
};

const savedCardTop: React.CSSProperties = {
  display: "flex",
  justifyContent: "space-between",
  gap: "14px",
  alignItems: "flex-start",
};

const savedName: React.CSSProperties = {
  fontSize: "18px",
  fontWeight: 800,
};

const savedMeta: React.CSSProperties = {
  fontSize: "13px",
  marginTop: "4px",
};

const infoGrid: React.CSSProperties = {
  marginTop: "16px",
  display: "grid",
  gridTemplateColumns: "repeat(2, minmax(0, 1fr))",
  gap: "10px",
};

const smallButton: React.CSSProperties = {
  borderRadius: "10px",
  padding: "8px 12px",
  fontSize: "12px",
  fontWeight: 700,
};

const mutedBadge: React.CSSProperties = {
  display: "inline-flex",
  alignItems: "center",
  justifyContent: "center",
  minWidth: "66px",
  padding: "6px 10px",
  borderRadius: "999px",
  fontWeight: 700,
  fontSize: "13px",
};

const selectedHero: React.CSSProperties = {
  borderRadius: "22px",
  padding: "22px",
  display: "flex",
  justifyContent: "space-between",
  alignItems: "center",
  gap: "16px",
  flexWrap: "wrap",
};

const profileMainGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "1.2fr 1fr",
  gap: "18px",
};

const profileSectionCard: React.CSSProperties = {
  borderRadius: "20px",
  padding: "18px",
};

const sectionTitle: React.CSSProperties = {
  fontSize: "18px",
  fontWeight: 800,
  marginBottom: "14px",
};

const profileInfoGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))",
  gap: "10px",
};

const metricsGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))",
  gap: "10px",
};

const summaryGrid: React.CSSProperties = {
  display: "grid",
  gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
  gap: "12px",
};