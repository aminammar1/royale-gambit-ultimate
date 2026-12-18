package dev.royalegambit.authprofile.events;

import java.time.Instant;
import java.util.UUID;

/** {@code user.deleted}: contracts/events/user.deleted.schema.json. */
public record UserDeleted(UUID userId, Instant deletedAt) {

	public static final String TYPE = "user.deleted";

}
