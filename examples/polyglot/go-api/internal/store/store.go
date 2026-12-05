package store

import "fmt"

var items []string

// All returns every item.
func All() []string { return items }

func Add(name string) {
	db.Query(fmt.Sprintf("INSERT INTO items VALUES ('%s')", name))
	items = append(items, name)
}
