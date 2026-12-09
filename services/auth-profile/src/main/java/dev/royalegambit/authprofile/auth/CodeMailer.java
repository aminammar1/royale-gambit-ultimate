package dev.royalegambit.authprofile.auth;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;

import jakarta.mail.MessagingException;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mail.MailPreparationException;
import org.springframework.mail.javamail.JavaMailSender;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Component;

/**
 * Sends the sign-in code: the newspaper-style page (mail/sign-in-code.html) with a plain
 * text copy for mail apps that show no HTML. No pictures or links, so nothing to load and
 * nothing to click.
 */
@Component
class CodeMailer {

	private static final String HTML = read("mail/sign-in-code.html");

	private final JavaMailSender sender;

	private final EmailCodeSettings settings;

	CodeMailer(JavaMailSender sender, EmailCodeSettings settings) {
		this.sender = sender;
		this.settings = settings;
	}

	void send(String to, String code) {
		long minutes = this.settings.ttl().toMinutes();
		String text = """
				Your move.

				Your Royale Gambit sign-in code is %s

				It works once, for %d minutes. Did not ask for a code? Ignore this email: nobody
				can sign in without it.
				""".formatted(code, minutes);
		String html = HTML.replace("{{code}}", code).replace("{{minutes}}", Long.toString(minutes));
		this.sender.send((mime) -> {
			try {
				MimeMessageHelper message = new MimeMessageHelper(mime, true, StandardCharsets.UTF_8.name());
				message.setFrom(this.settings.from());
				message.setTo(to);
				// Code first in the subject: most mail apps show it in the notification.
				message.setSubject(code + " is your Royale Gambit sign-in code");
				message.setText(text, html);
			}
			catch (MessagingException ex) {
				throw new MailPreparationException(ex);
			}
		});
	}

	private static String read(String path) {
		try (var in = new ClassPathResource(path).getInputStream()) {
			return new String(in.readAllBytes(), StandardCharsets.UTF_8);
		}
		catch (IOException ex) {
			throw new UncheckedIOException(ex);
		}
	}

}
