package app

import (
	"errors"
	"net/http"
	"regexp"
	"strings"
	"unicode/utf8"

	"github.com/gin-gonic/gin"
	"github.com/google/uuid"

	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/httpx"
	"github.com/aminammar1/royale-gambit-ultimate/services/games/internal/store"
)

func (s *server) listCollections(c *gin.Context) {
	list, err := s.Store.Collections(c.Request.Context(), owner(c))
	if err != nil {
		s.internal(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"collections": list})
}

// collectionName reads a CollectionName body: 1 to 60 characters once trimmed.
func collectionName(c *gin.Context) (string, bool) {
	var req struct {
		Name *string `json:"name"`
	}
	if !decode(c, 4<<10, &req) {
		return "", false
	}
	if req.Name == nil {
		invalid(c, "name is required")
		return "", false
	}
	name := strings.TrimSpace(*req.Name)
	if n := utf8.RuneCountInString(name); n < 1 || n > 60 || !plainText(name) {
		invalid(c, "name is 1 to 60 characters of text")
		return "", false
	}
	return name, true
}

func (s *server) collectionFailed(c *gin.Context, err error) {
	switch {
	case errors.Is(err, store.ErrNotFound):
		httpx.WriteProblem(c, http.StatusNotFound, "no such database")
	case errors.Is(err, store.ErrNameTaken):
		httpx.Abort(c, httpx.NewProblem(c, http.StatusConflict, "name-taken", "Name taken",
			"You already have a database of that name."))
	default:
		s.internal(c, err)
	}
}

func (s *server) createCollection(c *gin.Context) {
	name, ok := collectionName(c)
	if !ok {
		return
	}
	col, err := s.Store.CreateCollection(c.Request.Context(), owner(c), name)
	if err != nil {
		s.collectionFailed(c, err)
		return
	}
	c.JSON(http.StatusCreated, col)
}

func (s *server) renameCollection(c *gin.Context) {
	id, ok := idParam(c)
	if !ok {
		return
	}
	name, ok := collectionName(c)
	if !ok {
		return
	}
	col, err := s.Store.RenameCollection(c.Request.Context(), owner(c), id, name)
	if err != nil {
		s.collectionFailed(c, err)
		return
	}
	c.JSON(http.StatusOK, col)
}

func (s *server) deleteCollection(c *gin.Context) {
	id, ok := idParam(c)
	if !ok {
		return
	}
	n, err := s.Store.DeleteCollection(c.Request.Context(), owner(c), id)
	if err != nil {
		s.collectionFailed(c, err)
		return
	}
	c.JSON(http.StatusOK, gin.H{"deleted": n})
}

var countryRe = regexp.MustCompile(`^[A-Z]{2}(-[A-Z]{3})?$`)

func (s *server) shelves(c *gin.Context) {
	var names []string
	for _, n := range strings.Split(c.Query("names"), ",") {
		if n = strings.TrimSpace(n); n != "" {
			names = append(names, n)
		}
	}
	if len(c.Query("names")) > 1300 || len(names) > 20 || !plainText(c.Query("names")) {
		invalid(c, "names is up to 20 names, comma-separated")
		return
	}
	country, given := c.GetQuery("country")
	if given && !countryRe.MatchString(country) {
		invalid(c, "country is an ISO 3166-1 alpha-2 code, or GB-ENG, GB-SCT, GB-WLS")
		return
	}
	sh, err := s.Store.Shelves(c.Request.Context(), owner(c), names, country)
	if err != nil {
		s.internal(c, err)
		return
	}
	c.JSON(http.StatusOK, sh)
}

// collectionQuery reads searchGames' collection parameter; nil is the archive.
func collectionQuery(c *gin.Context) (*uuid.UUID, bool) {
	if !c.Request.URL.Query().Has("collection") {
		return nil, true
	}
	id, err := uuid.Parse(c.Query("collection"))
	if err != nil {
		invalid(c, "collection is a database's id")
		return nil, false
	}
	return &id, true
}
