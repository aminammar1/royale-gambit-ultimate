-- A game's review, from review.completed (the review service): the review and both accuracies.
ALTER TABLE games
    ADD COLUMN review_id      uuid,
    ADD COLUMN white_accuracy double precision,
    ADD COLUMN black_accuracy double precision;
