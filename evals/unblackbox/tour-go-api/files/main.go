package main

import (
	"os"

	"example.com/goapi/internal/store"
	"github.com/gin-gonic/gin"
)

func main() {
	r := gin.Default()
	r.GET("/items", listItems)
	r.POST("/items", createItem)
	r.Run(":" + os.Getenv("PORT"))
}

func listItems(c *gin.Context)  { c.JSON(200, store.All()) }
func createItem(c *gin.Context) { store.Add(c.Query("name")) }
