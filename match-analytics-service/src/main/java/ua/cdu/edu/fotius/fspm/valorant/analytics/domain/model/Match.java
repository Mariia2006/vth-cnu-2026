package ua.cdu.edu.fotius.fspm.valorant.analytics.domain.model;

import java.util.UUID;
import ua.cdu.edu.fotius.fspm.valorant.analytics.domain.exception.DomainException;

public class Match {
    private final String id;
    private final String rosterId;
    private final String mapName;
    private final boolean isWin;
    private final int roundMargin;
    private final PlayerPerformance performance;
    private int deltaRR;
    private String tierStatus;

    private Match(String id, String rosterId, String mapName, boolean isWin, int roundMargin,
            PlayerPerformance performance) {
        if (rosterId == null || rosterId.isBlank()) {
            throw new DomainException("INVALID_ROSTER_ID", "Roster ID is required");
        }
        if (mapName == null || mapName.isBlank()) {
            throw new DomainException("INVALID_MAP_NAME", "Map name is required");
        }
        if (roundMargin < 0) {
            throw new DomainException("INVALID_ROUND_MARGIN", "Round margin cannot be negative");
        }
        if (performance == null) {
            throw new DomainException("INVALID_PERFORMANCE", "Player performance is required");
        }
        this.id = id;
        this.rosterId = rosterId;
        this.mapName = mapName;
        this.isWin = isWin;
        this.roundMargin = roundMargin;
        this.performance = performance;
    }

    public static Match create(String rosterId, String mapName, boolean isWin, int roundMargin,
            PlayerPerformance performance) {
        return new Match(UUID.randomUUID().toString(), rosterId, mapName, isWin, roundMargin, performance);
    }

    public void applyRatingResult(int deltaRR, String tierStatus) {
        this.deltaRR = deltaRR;
        this.tierStatus = tierStatus;
    }

    public String getId() {
        return id;
    }

    public String getRosterId() {
        return rosterId;
    }

    public String getMapName() {
        return mapName;
    }

    public boolean isWin() {
        return isWin;
    }

    public String getResultLabel() {
        return isWin ? "WIN" : "LOSS";
    }

    public int getRoundMargin() {
        return roundMargin;
    }

    public PlayerPerformance getPerformance() {
        return performance;
    }

    public int getDeltaRR() {
        return deltaRR;
    }

    public String getTierStatus() {
        return tierStatus;
    }
}