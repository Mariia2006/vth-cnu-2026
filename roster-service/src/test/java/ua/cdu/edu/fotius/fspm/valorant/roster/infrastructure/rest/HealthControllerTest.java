package ua.cdu.edu.fotius.fspm.valorant.roster.infrastructure.rest;

import io.micronaut.http.HttpResponse;
import io.micronaut.http.HttpStatus;
import org.jdbi.v3.core.Jdbi;
import org.junit.jupiter.api.Test;

import java.sql.SQLException;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertNotNull;

class HealthControllerTest {

    @Test
    void returns503WhenDatabaseIsUnavailable() {
        Jdbi brokenJdbi = Jdbi.create(() -> {
            throw new SQLException("Simulated PostgreSQL connection failure");
        });
        HealthController controller = new HealthController(brokenJdbi);

        HttpResponse<HealthController.HealthResponse> response = controller.health();

        assertEquals(HttpStatus.SERVICE_UNAVAILABLE, response.getStatus());
        assertNotNull(response.body());
        assertEquals("DOWN", response.body().status());
        assertEquals("roster-service", response.body().service());
        assertEquals("DOWN", response.body().database());
    }
}
