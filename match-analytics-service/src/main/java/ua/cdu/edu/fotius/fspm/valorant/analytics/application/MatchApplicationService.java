package ua.cdu.edu.fotius.fspm.valorant.analytics.application;

import java.util.List;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;

import io.micronaut.http.HttpStatus;
import io.micronaut.http.client.exceptions.HttpClientResponseException;
import io.micronaut.http.exceptions.HttpStatusException;
import jakarta.inject.Inject;
import jakarta.inject.Singleton;
import ua.cdu.edu.fotius.fspm.valorant.analytics.domain.model.Match;
import ua.cdu.edu.fotius.fspm.valorant.analytics.domain.model.MatchHistoryRecord;
import ua.cdu.edu.fotius.fspm.valorant.analytics.domain.model.PlayerPerformance;
import ua.cdu.edu.fotius.fspm.valorant.analytics.infrastructure.client.RankCalculatorClient;
import ua.cdu.edu.fotius.fspm.valorant.analytics.infrastructure.client.RosterServiceClient;
import ua.cdu.edu.fotius.fspm.valorant.analytics.infrastructure.persistence.MatchRepository;

@Singleton
public class MatchApplicationService {

    private static final Logger log = LoggerFactory.getLogger(MatchApplicationService.class);

    private final MatchRepository matchRepository;
    private final RankCalculatorClient rankClient;
    private final RosterServiceClient rosterClient;

    @Inject
    public MatchApplicationService(MatchRepository matchRepository,
            RankCalculatorClient rankClient,
            RosterServiceClient rosterClient) {
        this.matchRepository = matchRepository;
        this.rankClient = rankClient;
        this.rosterClient = rosterClient;
    }

    public Match submitMatch(String rosterId, String playerId, String mapName, boolean isWin,
            int roundMargin, int kills, int deaths, int assists,
            int combatScore, boolean isAfk, String bearerToken) {
        // Створення та валідація доменної моделі
        PlayerPerformance performance = new PlayerPerformance(playerId, kills, deaths, assists, combatScore, isAfk);
        Match match = Match.create(rosterId, mapName, isWin, roundMargin, performance);

        // Перевірка стану ростера у Roster Service (fail-fast)
        verifyRosterIsLocked(rosterId, bearerToken);

        // Розрахунок зміни рейтингу у Rank Calculator Service
        var rankRes = rankClient.calculateRating(new RankCalculatorClient.RankCalculationRequest(
                isWin, roundMargin, kills, deaths, assists, combatScore, isAfk));
        match.applyRatingResult(rankRes.deltaRR(), rankRes.tierStatus());
        log.info("Rank calculated for match {}: deltaRR={}, tierStatus={}", match.getId(), rankRes.deltaRR(),
                rankRes.tierStatus());

        // Архівація ростера
        archiveRoster(rosterId, bearerToken);

        // Збереження у БД із компенсуючою транзакцією у разі збою
        try {
            matchRepository.save(match);
            log.info("Match {} persisted successfully", match.getId());
        } catch (Exception e) {
            compensateArchive(rosterId, bearerToken);
            throw new HttpStatusException(HttpStatus.INTERNAL_SERVER_ERROR,
                    "Failed to persist match: " + e.getMessage());
        }

        return match;
    }

    public List<MatchHistoryRecord> getMatchHistory(String playerId) {
        return matchRepository.findHistoryByPlayerId(playerId);
    }

    private void verifyRosterIsLocked(String rosterId, String token) {
        try {
            var roster = rosterClient.getRoster(rosterId, token);
            if ("ARCHIVED".equals(roster.status())) {
                throw new HttpStatusException(HttpStatus.CONFLICT, "Match already submitted for roster " + rosterId);
            }
            if (!"LOCKED".equals(roster.status())) {
                throw new HttpStatusException(HttpStatus.BAD_REQUEST,
                        "Roster must be LOCKED before match submission (current status: " + roster.status() + ")");
            }
        } catch (HttpStatusException e) {
            throw e;
        } catch (HttpClientResponseException e) {
            if (e.getStatus().getCode() == 404) {
                throw new HttpStatusException(HttpStatus.BAD_REQUEST, "Roster not found for roster " + rosterId);
            }
            throw new HttpStatusException(HttpStatus.BAD_REQUEST,
                    "Could not verify roster status for roster " + rosterId + ": " + e.getMessage());
        } catch (Exception e) {
            throw new HttpStatusException(HttpStatus.BAD_REQUEST,
                    "Could not verify roster status for roster " + rosterId + ": " + e.getMessage());
        }
    }

    private void archiveRoster(String rosterId, String token) {
        try {
            rosterClient.archiveRoster(rosterId, token);
            log.info("Roster {} archived", rosterId);
        } catch (HttpClientResponseException e) {
            if (e.getStatus().getCode() == 409) {
                throw new HttpStatusException(HttpStatus.CONFLICT, "Match already submitted for roster " + rosterId);
            }
            throw new HttpStatusException(HttpStatus.BAD_REQUEST,
                    "Failed to archive roster " + rosterId + ": " + e.getMessage());
        } catch (Exception e) {
            throw new HttpStatusException(HttpStatus.BAD_REQUEST,
                    "Failed to archive roster " + rosterId + ": " + e.getMessage());
        }
    }

    private void compensateArchive(String rosterId, String token) {
        try {
            rosterClient.unarchiveRoster(rosterId, token);
            log.info("Compensated: roster {} unarchived", rosterId);
        } catch (Exception ignored) {
            log.warn("Compensation failed for roster {}: {}", rosterId, ignored.getMessage());
        }
    }
}