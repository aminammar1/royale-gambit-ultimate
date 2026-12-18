package dev.royalegambit.authprofile.auth;

import java.util.UUID;

import dev.royalegambit.authprofile.ServiceIntegrationTest;
import dev.royalegambit.authprofile.support.AuthSteps;
import dev.royalegambit.authprofile.support.Http;
import dev.royalegambit.authprofile.support.Mailbox;
import dev.royalegambit.authprofile.support.MailpitContainer;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import tools.jackson.databind.JsonNode;
import tools.jackson.databind.ObjectMapper;

import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.jdbc.core.simple.JdbcClient;

import static org.assertj.core.api.Assertions.assertThat;

@ServiceIntegrationTest
class AccountIntegrationTest {

	@LocalServerPort
	int port;

	@Autowired
	ObjectMapper json;

	@Autowired
	MailpitContainer mailpit;

	@Autowired
	JdbcClient jdbc;

	Http http;

	AuthSteps auth;

	@BeforeEach
	void setUp() {
		this.http = new Http(this.port, this.json);
		this.auth = new AuthSteps(this.http, new Mailbox(this.mailpit, this.json));
	}

	@Test
	void deletingAnAccountLeavesNothingAndAnnouncesIt() {
		String email = AuthSteps.freshEmail();
		JsonNode tokens = this.auth.signIn(email);
		String access = tokens.get("access_token").asString();
		UUID id = UUID.fromString(tokens.get("user_id").asString());
		String profile = "{\"username\":\"del%s\",\"country\":\"MA\",\"settings\":{},\"updated_at\":\"2026-12-18T10:00:00Z\"}"
			.formatted(id.toString().substring(0, 8));
		assertThat(this.http.put("/v1/profile", profile, access).statusCode()).isEqualTo(200);

		assertThat(delete(access)).isEqualTo(204);

		for (String table : new String[] { "users WHERE id", "identities WHERE user_id", "profiles WHERE user_id",
				"refresh_tokens WHERE user_id" }) {
			assertThat(count("SELECT count(*) FROM " + table + " = :id", id)).as(table).isZero();
		}
		assertThat(this.jdbc.sql("SELECT count(*) FROM email_codes WHERE email = :email")
			.param("email", email)
			.query(Integer.class)
			.single()).isZero();
		assertThat(
				count("SELECT count(*) FROM outbox WHERE type = 'user.deleted' AND data->>'user_id' = :id::text", id))
			.isEqualTo(1);
		String data = this.jdbc
			.sql("SELECT data::text FROM outbox WHERE type = 'user.deleted' AND data->>'user_id' = :id::text")
			.param("id", id)
			.query(String.class)
			.single();
		assertThat(this.json.readTree(data).propertyNames()).containsExactlyInAnyOrder("user_id", "deleted_at");

		// Asked again with the same (still unexpired) token: nothing left, nothing
		// announced twice.
		assertThat(delete(access)).isEqualTo(204);
		assertThat(
				count("SELECT count(*) FROM outbox WHERE type = 'user.deleted' AND data->>'user_id' = :id::text", id))
			.isEqualTo(1);
	}

	@Test
	void theOldRefreshTokenIsDeadAndTheSameEmailStartsAFreshAccount() {
		String email = AuthSteps.freshEmail();
		JsonNode tokens = this.auth.signIn(email);
		assertThat(delete(tokens.get("access_token").asString())).isEqualTo(204);

		this.http.problem(this.http.post("/v1/auth/refresh",
				"{\"refresh_token\":\"" + tokens.get("refresh_token").asString() + "\"}"), 401);
		JsonNode again = this.auth.signIn(email);
		assertThat(again.get("user_id")).isNotEqualTo(tokens.get("user_id"));
		this.http.problem(this.http.get("/v1/profile", again.get("access_token").asString()), 404);
	}

	@Test
	void aTokenOfADeletedAccountCannotWriteAnyMore() {
		String access = this.auth.signIn(AuthSteps.freshEmail()).get("access_token").asString();
		assertThat(delete(access)).isEqualTo(204);
		String profile = "{\"username\":\"gone%s\",\"country\":\"MA\",\"settings\":{},\"updated_at\":\"2026-12-18T10:00:00Z\"}"
			.formatted(UUID.randomUUID().toString().substring(0, 8));
		this.http.problem(this.http.put("/v1/profile", profile, access), 401);
		this.http.problem(this.auth.linkEmail(AuthSteps.freshEmail(), access), 401);
	}

	@Test
	void onlyASignedInUserCanDeleteAnAccount() {
		this.http.problem(this.http.send("DELETE", "/v1/account", null, null), 401);
		this.http.problem(
				this.http.send("DELETE", "/v1/account", null, this.auth.guest().get("access_token").asString()), 403);
	}

	private int delete(String bearer) {
		return this.http.send("DELETE", "/v1/account", null, bearer).statusCode();
	}

	private int count(String sql, UUID id) {
		return this.jdbc.sql(sql).param("id", id).query(Integer.class).single();
	}

}
