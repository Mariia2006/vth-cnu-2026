package ua.cdu.edu.fotius.fspm.valorant.analytics.domain.model;

public record MatchHistoryRecord(
        String matchId,
        String mapName,
        String result,
        int deltaRR,
        String tierStatus) {
}