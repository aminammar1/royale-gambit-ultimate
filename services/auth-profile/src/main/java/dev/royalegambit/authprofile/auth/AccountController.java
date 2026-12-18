package dev.royalegambit.authprofile.auth;

import java.time.Instant;
import java.util.UUID;

import dev.royalegambit.authprofile.events.Outbox;
import dev.royalegambit.authprofile.events.UserDeleted;

import org.springframework.http.HttpStatus;
import org.springframework.security.core.annotation.AuthenticationPrincipal;
import org.springframework.security.oauth2.jwt.Jwt;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.bind.annotation.DeleteMapping;
import org.springframework.web.bind.annotation.ResponseStatus;
import org.springframework.web.bind.annotation.RestController;

/**
 * The signed-in player deletes their account. Guests are turned away by SecurityConfig.
 * The other services hear of it through {@code user.deleted} and delete what they keep.
 */
@RestController
class AccountController {

	private final Accounts accounts;

	private final Outbox outbox;

	AccountController(Accounts accounts, Outbox outbox) {
		this.accounts = accounts;
		this.outbox = outbox;
	}

	@DeleteMapping("/v1/account")
	@ResponseStatus(HttpStatus.NO_CONTENT)
	@Transactional
	public void delete(@AuthenticationPrincipal Jwt token) {
		UUID id = UUID.fromString(token.getSubject());
		// Deleting twice (a retried request) finds nothing and publishes nothing more.
		if (this.accounts.delete(id)) {
			this.outbox.append(UserDeleted.TYPE, new UserDeleted(id, Instant.now()));
		}
	}

}
